import { z } from "zod";
import { addComment, setLike } from "@/lib/catalog";

const socialInput = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("like"),
    visitorId: z.uuid(),
    liked: z.boolean(),
  }),
  z.strictObject({
    action: z.literal("comment"),
    visitorId: z.uuid(),
    author: z.string().trim().min(2).max(32),
    text: z.string().trim().min(2).max(280),
  }),
]);

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") {
    return Response.json({ error: "JSON bekleniyor." }, { status: 415 });
  }
  const { id } = await context.params;
  const parsed = socialInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: "Geçersiz istek." }, { status: 400 });
  }
  try {
    if (parsed.data.action === "like") {
      const entry = await setLike(id, parsed.data.visitorId, parsed.data.liked);
      if (!entry) return Response.json({ error: "Oyun bulunamadı." }, { status: 404 });
      return Response.json({ likes: entry.likedBy.length, liked: entry.likedBy.includes(parsed.data.visitorId) });
    }
    const entry = await addComment(id, parsed.data.author, parsed.data.text);
    if (!entry) return Response.json({ error: "Oyun bulunamadı." }, { status: 404 });
    return Response.json({ comments: entry.comments, likes: entry.likedBy.length });
  } catch {
    return Response.json({ error: "Bu içerik kabul edilmedi." }, { status: 422 });
  }
}
