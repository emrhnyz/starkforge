import { z } from "zod";
import { generateGemini, GeminiError, InvalidProgram, models } from "@/lib/gemini";
import { repairSchema } from "@/games/custom/protocol";
import { gameSchema, type GameSpec } from "@/lib/game";
import { mockGenerate, parsePrompt } from "@/lib/mock-generate";
import { moderatePrompt } from "@/lib/moderation";

const input = z.strictObject({
  prompt: z.string().trim().min(3).max(500),
  previous: gameSchema.optional(),
  repair: repairSchema.optional(),
  choice: z.enum(["primary", "fallback", "local"]).default("primary"),
});

function fail(error: string, status = 400, retry?: "fallback" | "local") {
  return Response.json({ error, retry }, { status });
}

export async function POST(request: Request) {
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") {
    return fail("JSON bekleniyor.", 415);
  }
  if (Number(request.headers.get("content-length")) > 131072) return fail("İstek çok uzun.", 413);
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("Geçerli bir oyun fikri yaz (3–500 karakter).");
  const { prompt, previous, choice, repair } = parsed.data;
  const check = moderatePrompt(prompt);
  if (!check.ok) return fail(check.reason);
  if (previous && !moderatePrompt(previous.title, false).ok) return fail("Önceki başlık geçersiz.");

  const intent = parsePrompt(prompt);
  const live = process.env.NODE_ENV === "development" && process.env.MOCK_AI === "0" && choice !== "local";
  const unsupported = live
    ? "Oynanabilir bir sonuç çıkmadı. Tek oyunculu bir 2D fikir dene; karakteri, hareketi ve hedefi yaz."
    : "Bu isteği uygulayamadım. Yerel demo yalnızca koşu, uçuş ve hafıza oyunlarını destekliyor.";

  function accepts(result: GameSpec | null): boolean {
    if (!result || !moderatePrompt(result.title, false).ok || /flap+y[\s-]*bird/i.test(result.title)) return false;
    if (result.templateId === "custom") {
      if (previous?.templateId !== "custom") return true;
      return previous.program.trim() !== result.program.trim() || previous.theme !== result.theme ||
        (intent.rename && previous.title !== result.title);
    }
    if (intent.templateId && result.templateId !== intent.templateId) return false;
    if (!previous) return true;
    const changed = result.templateId !== previous.templateId || result.theme !== previous.theme ||
      result.difficulty !== previous.difficulty;
    return changed || ((intent.rename || Boolean(intent.name)) && previous.title !== result.title);
  }
  try {
    let game, model;
    if (live) {
      const host = request.headers.get("host");
      if (!host || !/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host)
          || request.headers.get("origin") !== `http://${host}`) {
        return fail("Gemini yalnızca yerel geliştirmede kullanılabilir.", 403);
      }
      const key = process.env.GEMINI_API_KEY?.trim();
      if (!key) return fail("Gemini anahtarı eksik. .env.local içinde GEMINI_API_KEY ayarla veya MOCK_AI=1 kullan.", 503);
      model = models[choice];
      game = await generateGemini(key, prompt, previous, choice, repair);
    } else {
      if (previous?.templateId === "custom") return fail("Bu oyunu düzenlemek için Gemini gerekiyor.", 422);
      game = mockGenerate(prompt, previous);
    }
    if (!accepts(game)) return fail(unsupported, 422);
    return Response.json({ game: gameSchema.parse(game), mode: live ? "gemini" : "mock", model });
  } catch (error) {
    if (error instanceof InvalidProgram) {
      return Response.json({
        error: "Oyun kuralları çalıştırılabilir biçimde yazılamadı. Mevcut oyun korunuyor.",
        repair: repair ? undefined : { program: error.program, issue: { reason: "syntax", frame: 0 } },
      }, { status: 422 });
    }
    if (error instanceof GeminiError) {
      if (error.status === 503) {
        const primary = choice === "primary";
        const name = primary ? "Hydrogen" : "Flash-Lite";
        return fail(`${name} şu an kullanılamıyor (503). Daha sonra tekrar dene.`,
          503, primary ? "fallback" : "local");
      }
      if (error.status === 429) return fail("Gemini istek sınırına ulaşıldı. Daha sonra tekrar dene.", 429, "local");
      if (error.status === 401 || error.status === 403) {
        return fail("Gemini erişimi reddetti. API anahtarını ve proje izinlerini kontrol et.", 502);
      }
      if (error.status === 400 || error.status === 404) {
        return fail("Gemini isteği kabul etmedi. Anahtar ve model ayarlarını kontrol et.", 502);
      }
    }
    if (error instanceof Error && error.name === "TimeoutError") {
      return fail("Gemini yanıtı zaman aşımına uğradı. Önceki oyun korunuyor.", 504, "local");
    }
    return fail("Üretim tamamlanamadı. Önceki oyun korunuyor.", 502);
  }
}
