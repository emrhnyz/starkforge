import { getPublished } from "@/lib/catalog";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const entry = await getPublished(id);
  if (!entry) return Response.json({ error: "Oyun bulunamadı." }, { status: 404 });
  return Response.json({
    id: entry.id,
    created: entry.created,
    updated: entry.updated,
    creatorName: entry.creatorName,
    contentHash: entry.contentHash,
    game: entry.game,
    likes: entry.likedBy.length,
    likedBy: entry.likedBy,
    comments: entry.comments,
    onchain: entry.onchain ?? null,
  });
}
