/** Local PoC denylist runs before mock generation or any Gemini call. */
const BLOCKED = [
  "mario",
  "pokemon",
  "pokémon",
  "zelda",
  "sonic",
  "minecraft",
  "fortnite",
  "disney",
  "pikachu",
  "luigi",
  "bowser",
  "link from zelda",
];

export type ModerationResult =
  | { ok: true }
  | { ok: false; reason: string };

export function moderatePrompt(prompt: string, allowInspiration = true): ModerationResult {
  if (prompt.length > 500) return { ok: false, reason: "En fazla 500 karakter kullan." };
  const lower = prompt.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").replaceAll("ı", "i");
  const hit = BLOCKED.find((term) => lower.includes(term));
  const inspiration = allowInspiration && /\b(benzer|gibi|esinlen|tarzi|inspired|similar|like)/.test(lower);
  const copy = /\b(birebir|kopya|aynis|clone|exact|replica)/.test(lower);
  if ((hit && !inspiration) || (copy && (hit || /flap+y[\s-]*bird/.test(lower)))) {
    return {
      ok: false,
      reason: "Telifli içerik yerine özgün bir karakter ve istediğin oyun kurallarını tarif et.",
    };
  }
  if (prompt.trim().length < 3) {
    return { ok: false, reason: "Prompt çok kısa." };
  }
  return { ok: true };
}
