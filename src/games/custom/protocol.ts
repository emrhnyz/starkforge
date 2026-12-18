import { z } from "zod";
import manifest from "../../../packages/assets/manifest.json";
import { parsePaint } from "./colors";

export const sprites = Object.entries(manifest.assets)
  .filter(([, url]) => url.endsWith(".png"))
  .map(([id]) => id);
export const sounds = Object.entries(manifest.assets)
  .filter(([, url]) => url.endsWith(".ogg"))
  .map(([id]) => id);

export const idleInput = {
  x: 360, y: 200, held: false, tap: false,
  left: false, right: false, up: false, down: false, space: false, press: false,
  leftPress: false, rightPress: false, upPress: false, downPress: false,
};
export type GameInput = typeof idleInput;
export type WorkerRequest =
  | { type: "boot" | "check"; program: string }
  | { type: "tick"; dt: number; input: GameInput };

const position = z.number().min(-10000).max(10000);
const size = z.number().min(0).max(1600);
const color = z.string().max(48).transform((value, ctx) => {
  const paint = parsePaint(value);
  if (paint) return paint;
  ctx.addIssue({ code: "custom", message: "Invalid color" });
  return z.NEVER;
});
const alpha = z.number().min(0).max(1).default(1);
const point = { x: position, y: position };
const shape = { ...point, color, alpha };
const bounds = { ...shape, w: size, h: size };
const drawing = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("sprite"), id: z.string().regex(/^[a-z0-9_-]{1,48}$/i),
    ...point, w: size, h: size, angle: z.number(), tint: color.optional(), alpha }),
  z.object({ kind: z.literal("box"), ...bounds }),
  z.object({ kind: z.literal("card"), x: position, y: position, w: size, h: size,
    open: z.boolean(), matched: z.boolean(), focused: z.boolean() }),
  z.object({ kind: z.literal("ledge"), x: position, y: position, w: size }),
  z.object({ kind: z.literal("road"), lanes: z.number().int().min(1).max(10),
    w: z.number().min(100).max(720), scroll: z.number(), x: position, y: position }),
  z.object({ kind: z.literal("ellipse"), ...bounds }),
  z.object({ kind: z.literal("circle"), ...shape, r: size }),
  z.object({ kind: z.literal("glow"), ...shape, r: size }),
  z.object({ kind: z.literal("triangle"), ...shape, x2: position, y2: position, x3: position, y3: position }),
  z.object({ kind: z.literal("beam"), ...bounds, angle: z.number() }),
  z.object({ kind: z.literal("text"), ...shape, value: z.string().max(80), size: z.number().min(6).max(60) }),
]).transform((item) => {
  if (item.kind !== "sprite" || sprites.includes(item.id)) return item;
  const alias = /^(car|ship)[_-]([a-z]+)$/i.exec(item.id);
  const tint = item.tint ?? (alias && parsePaint(alias[2]));
  if (alias && tint) {
    return { ...item, id: alias[1].toLowerCase() === "car" ? "car_red" : "ship", tint };
  }
  // An invented sprite name is never resolved as a URL or Phaser texture key.
  return { kind: "marker" as const, x: item.x, y: item.y, w: item.w, h: item.h,
    color: tint ?? { hex: "#70e5ff", opacity: 1 }, alpha: item.alpha };
});
export const frameSchema = z.object({
  items: z.array(drawing).max(220),
  sounds: z.array(z.enum(sounds)).max(4),
  score: z.number().int().min(0).max(9999999),
  won: z.boolean().nullable(),
});
export type GameFrame = z.infer<typeof frameSchema>;
export const issueSchema = z.strictObject({
  reason: z.enum(["syntax", "execution", "drawing", "empty", "earlyEnd", "stuck", "worker"]),
  frame: z.number().int().min(0).max(300),
  field: z.string().regex(/^[a-zA-Z0-9_.]{1,60}$/).optional(),
});
export type GameIssue = z.infer<typeof issueSchema>;
export const repairSchema = z.strictObject({
  program: z.string().min(40).max(12000),
  issue: issueSchema,
});
export type GameRepair = z.infer<typeof repairSchema>;
export type WorkerResponse = { type: "frame"; frame: GameFrame } | { type: "ready" } | { type: "error"; issue: GameIssue };
