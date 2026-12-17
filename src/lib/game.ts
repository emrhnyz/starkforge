import { z } from "zod";
import runner from "../../templates/runner/config.json";
import puzzle from "../../templates/puzzle/config.json";
import flight from "../../templates/flight/config.json";
import manifest from "../../packages/assets/manifest.json";

export const assets = manifest.assets;
export const templates = { runner, puzzle, flight };
export const templateNames = { runner: "Koşu", puzzle: "Hafıza", flight: "Uçuş", custom: "Özel oyun" };
export const themes = {
  meadow: { name: "Mantar Vadisi", bg: "mushrooms", tile: "grass", sky: "#95e0ff", tint: 0xc6efff },
  forest: { name: "Zümrüt Ormanı", bg: "trees", tile: "grass", sky: "#96eddd", tint: 0xb4f6cf },
  space: { name: "Kozmik Gece", bg: "hills", tile: "purple", sky: "#29224e", tint: 0x845acb },
  ice: { name: "Buz Tepeleri", bg: "hills", tile: "snow", sky: "#c9efff", tint: 0x99d7ff },
  lava: { name: "Lav Çölü", bg: "desert", tile: "sand", sky: "#ffbd81", tint: 0xff9068 },
  night: { name: "Gece Ormanı", bg: "trees", tile: "purple", sky: "#151f41", tint: 0x5774ab },
} as const;

export const difficultyNames = { easy: "Kolay", normal: "Normal", hard: "Zor" };
export const presetSchema = z.strictObject({
  templateId: z.enum(["runner", "puzzle", "flight"]),
  theme: z.enum(["meadow", "forest", "space", "ice", "lava", "night"]),
  difficulty: z.enum(["easy", "normal", "hard"]),
  title: z.string().trim().min(3).max(48),
});
export const customSchema = presetSchema.omit({ templateId: true }).extend({
  goal: z.string().trim().min(3).max(180),
  controls: z.string().trim().min(3).max(180),
  program: z.string().trim().min(40).max(12000),
});
export const generatedSchema = customSchema.extend({ templateId: z.literal("custom") });
export const gameSchema = z.discriminatedUnion("templateId", [presetSchema, generatedSchema]);
export type PresetGame = z.infer<typeof presetSchema>;
export type GeneratedGame = z.infer<typeof generatedSchema>;
export type GameSpec = z.infer<typeof gameSchema>;
export const demo: PresetGame = {
  title: runner.title, templateId: "runner", theme: "meadow", difficulty: "normal",
};
