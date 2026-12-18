import { z } from "zod";
import { gameSchema } from "@/lib/game";
import { listCatalog, publishGame } from "@/lib/catalog";

const publishInput = z.strictObject({
  game: gameSchema,
  creatorName: z.string().trim().min(2).max(32),
  projectId: z.uuid().optional(),
});

export async function GET() {
  return Response.json({ games: await listCatalog() });
}

export async function POST(request: Request) {
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") {
    return Response.json({ error: "JSON bekleniyor." }, { status: 415 });
  }
  if (Number(request.headers.get("content-length")) > 131072) {
    return Response.json({ error: "İstek çok uzun." }, { status: 413 });
  }
  const parsed = publishInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: "Yayın için geçerli bir oyun ve yaratıcı adı gerekli." }, { status: 400 });
  }
  try {
    const published = await publishGame(parsed.data);
    return Response.json({
      id: published.id,
      contentHash: published.contentHash,
      url: `/play/${published.id}`,
    });
  } catch {
    return Response.json({ error: "Bu oyun yayınlanamadı. Başlık veya isim uygun değil." }, { status: 422 });
  }
}
