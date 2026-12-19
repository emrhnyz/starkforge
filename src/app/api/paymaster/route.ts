import { checkPaymasterRequest } from "@/lib/chain/paymaster-policy";

/**
 * Sponsored-gas proxy in front of the AVNU paymaster. The API key stays on the server, and only
 * StarkForge registry calls are forwarded (see paymaster-policy.ts), so the key cannot be used
 * to pay for arbitrary transactions.
 */
const PAYMASTER_URL = process.env.AVNU_PAYMASTER_URL ?? "https://sepolia.paymaster.avnu.fi";
const MAX_BODY = 32 * 1024;
const WINDOW_MS = 10 * 60 * 1000;
const MAX_SPONSORED_PER_WINDOW = 30;

// Per-process and best effort; a public deployment needs a shared store and a trusted client IP.
const recent = new Map<string, number[]>();

function overLimit(client: string, now = Date.now()) {
  const hits = (recent.get(client) ?? []).filter((at) => now - at < WINDOW_MS);
  hits.push(now);
  recent.set(client, hits);
  if (recent.size > 10_000) recent.clear();
  return hits.length > MAX_SPONSORED_PER_WINDOW;
}

const rpcError = (id: unknown, code: number, message: string, status: number) =>
  Response.json({ jsonrpc: "2.0", id: id ?? null, error: { code, message } }, { status });

export async function POST(request: Request) {
  const apiKey = process.env.AVNU_PAYMASTER_API_KEY;
  if (!apiKey) return rpcError(null, 163, "Gas sponsorluğu bu sunucuda yapılandırılmadı.", 503);
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") {
    return rpcError(null, -32700, "JSON bekleniyor.", 415);
  }
  const text = await request.text();
  if (text.length > MAX_BODY) return rpcError(null, -32600, "İstek çok büyük.", 413);

  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return rpcError(null, -32700, "Geçersiz JSON.", 400);
  }
  const id = typeof body === "object" && body !== null && "id" in body ? (body as { id: unknown }).id : null;
  const verdict = checkPaymasterRequest(body);
  if (!verdict.ok) return rpcError(id, -32600, `Bu işlem sponsorlanmıyor (${verdict.reason}).`, 403);

  const method = (body as { method: string }).method;
  if (method === "paymaster_buildTransaction" || method === "paymaster_executeTransaction") {
    const client = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
    if (overLimit(client)) return rpcError(id, -32005, "Çok fazla işlem. Biraz sonra tekrar dene.", 429);
  }

  let upstream: Response;
  try {
    upstream = await fetch(PAYMASTER_URL, {
      method: "POST",
      headers: { "content-type": "application/json", "x-paymaster-api-key": apiKey },
      body: text,
      signal: AbortSignal.timeout(30_000),
      cache: "no-store",
    });
  } catch {
    return rpcError(id, -32603, "Paymaster'a ulaşılamadı.", 502);
  }
  return new Response(await upstream.text(), {
    status: upstream.status,
    headers: { "content-type": upstream.headers.get("content-type") ?? "application/json" },
  });
}
