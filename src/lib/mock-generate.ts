import { demo, templates, themes, type PresetGame as GameSpec } from "./game";

const keywords: [GameSpec["theme"], RegExp][] = [
  ["space", /\b(space|uzay|cosmic|galaksi|astro|neon|kozmik)/],
  ["ice", /\b(ice|buz|snow|kar\b|karli|frozen|arctic)/],
  ["lava", /\b(lav|fire|ates|volkan|magma|col\b|desert)/],
  ["night", /\b(night|gece|city|sehir|cyber|dark)/],
  ["forest", /\b(forest|orman|nature|leaf|jungle|yesil)/],
  ["meadow", /\b(mantar|mushroom|vadi|meadow)/],
];

export function parsePrompt(prompt: string) {
  const text = prompt.toLowerCase().replaceAll("ı", "i").normalize("NFD").replace(/\p{M}/gu, "");
  const theme = keywords.find(([, pattern]) => pattern.test(text))?.[0];
  const reference = /\bflap+y[\s-]*bird/.test(text);
  const unsupported = /\b(futbol|football|soccer|basketbol|satranc|chess|araba|racing|yaris|multiplayer|3d|tetris|sudoku|yilan|snake|shooter|fps\b|tower defense|merge\b)/.test(text)
    || (reference && /\b(birebir|kopya|aynis|clone|exact|replica)/.test(text));
  const templateId: GameSpec["templateId"] | undefined =
    reference || /\b(ucus|ucan|ucur|kanat|flap|flight|flying|fly\b|tap.to.fly|kus\b)/.test(text)
      || /(?:dokun|tikla|basin|tap).*(?:yuksel|havalan|uc\b|rise)/.test(text)
      ? "flight" : /\b(puzzle|bulmaca|hafiza|kart|eslestir|memory|match|grid)/.test(text)
        ? "puzzle" : /\b(runner|kos|zipla|jump|run\b)/.test(text) ? "runner" : undefined;
  const difficulty: GameSpec["difficulty"] | undefined = /\b(zor|hizli|hizlan|hard|fast|daralt)/.test(text) ? "hard"
    : /\b(kolay|yavas|easy|slow)/.test(text) ? "easy"
    : /\b(normal|orta|medium)/.test(text) ? "normal" : undefined;
  const name = prompt.match(/["“]([^"”\n]{3,48})["”]/)?.[1]?.trim();
  const rename = /\b(adi|isim|ism|baslik|name|title|rename)/.test(text);
  return { templateId, difficulty, theme, unsupported, name, rename };
}

export function mockGenerate(prompt: string, previous?: GameSpec): GameSpec | null {
  const request = parsePrompt(prompt);
  if (request.unsupported || (!previous && !request.templateId)) return null;
  const base = previous ?? demo;
  const templateId = request.templateId ?? base.templateId;
  const theme = request.theme ?? (templateId === "flight" && base.templateId !== "flight" ? "night" : base.theme);
  const difficulty = request.difficulty ?? base.difficulty;
  const title = previous && theme === base.theme && templateId === base.templateId
    ? previous.title : templateId === "flight" ? templates.flight.title
      : themes[theme].name + (templateId === "puzzle" ? " · Hafıza" : "");
  return { templateId, theme, difficulty, title: request.name || title };
}
