import { z } from "zod";
import { getPublished, setOnchain } from "@/lib/catalog";
import { verifyPublication } from "@/lib/chain/verify";

const input = z.strictObject({ txHash: z.string().regex(/^0x[0-9a-fA-F]{1,64}$/) });

const rejected = {
  "tx-failed": "Starknet işlemi başarısız oldu.",
  "no-event": "Bu işlem bu oyunu yayınlamıyor.",
  "content-mismatch": "Zincirdeki kayıt bu oyunun içeriğiyle eşleşmiyor.",
} as const;

/**
 * Records a game's GameRegistry publication after checking the transaction on Starknet.
 * Only what the chain says is stored, so the caller does not need to be trusted.
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!z.uuid().safeParse(id).success) return Response.json({ error: "Oyun bulunamadı." }, { status: 404 });
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") {
    return Response.json({ error: "JSON bekleniyor." }, { status: 415 });
  }
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Geçerli bir işlem hash'i gerekli." }, { status: 400 });

  const entry = await getPublished(id);
  if (!entry) return Response.json({ error: "Oyun bulunamadı." }, { status: 404 });
  if (entry.onchain) return Response.json({ onchain: entry.onchain });

  let result;
  try {
    result = await verifyPublication(entry.id, entry.contentHash, parsed.data.txHash);
  } catch {
    return Response.json({ error: "Starknet'e ulaşılamadı." }, { status: 502 });
  }
  if (result.status === "pending") return Response.json({ status: "pending" }, { status: 202 });
  if (result.status === "rejected") return Response.json({ error: rejected[result.reason] }, { status: 409 });

  const saved = await setOnchain(id, result.onchain);
  return Response.json({ onchain: saved?.onchain ?? result.onchain });
}
