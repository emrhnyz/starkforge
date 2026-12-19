import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { gameSchema, type GameSpec } from "./game";
import { moderatePrompt } from "./moderation";
import { fruitRush, jewelMatch, mossJumper, nightDriver, starHunter } from "@/games/custom/showcase";

function catalogRoot() {
  return process.env.STARKFORGE_CATALOG_DIR
    ? path.resolve(process.env.STARKFORGE_CATALOG_DIR)
    : path.join(process.cwd(), ".starkforge", "catalog");
}
function gamesDir() {
  return path.join(catalogRoot(), "games");
}

const commentSchema = z.strictObject({
  id: z.uuid(),
  author: z.string().trim().min(2).max(32),
  text: z.string().trim().min(2).max(280),
  created: z.number().int().nonnegative(),
});

const onchainSchema = z.strictObject({
  creator: z.string().regex(/^0x[0-9a-f]{64}$/),
  txHash: z.string().regex(/^0x[0-9a-f]{64}$/),
  blockNumber: z.number().int().nonnegative(),
  verifiedAt: z.number().int().nonnegative(),
});

export const publishedSchema = z.strictObject({
  id: z.uuid(),
  created: z.number().int().nonnegative(),
  updated: z.number().int().nonnegative(),
  creatorName: z.string().trim().min(2).max(32),
  projectId: z.uuid().optional(),
  contentHash: z.string().regex(/^[a-f0-9]{64}$/),
  game: gameSchema,
  likedBy: z.array(z.string().uuid()).max(5000),
  comments: z.array(commentSchema).max(200),
  /** Set once the GameRegistry publish transaction is verified (see lib/chain/verify.ts). */
  onchain: onchainSchema.optional(),
});

export type PublishedGame = z.infer<typeof publishedSchema>;
export type CatalogSummary = {
  id: string;
  created: number;
  updated: number;
  creatorName: string;
  title: string;
  theme: GameSpec["theme"];
  templateId: GameSpec["templateId"];
  goal: string;
  likes: number;
  comments: number;
  contentHash: string;
};

function hashGame(game: GameSpec) {
  return createHash("sha256").update(JSON.stringify(game)).digest("hex");
}

function summary(entry: PublishedGame): CatalogSummary {
  return {
    id: entry.id,
    created: entry.created,
    updated: entry.updated,
    creatorName: entry.creatorName,
    title: entry.game.title,
    theme: entry.game.theme,
    templateId: entry.game.templateId,
    goal: entry.game.templateId === "custom" ? entry.game.goal : entry.game.title,
    likes: entry.likedBy.length,
    comments: entry.comments.length,
    contentHash: entry.contentHash,
  };
}

async function ensureDir() {
  await mkdir(gamesDir(), { recursive: true });
}

async function writeGame(entry: PublishedGame) {
  await ensureDir();
  const parsed = publishedSchema.parse(entry);
  await writeFile(path.join(gamesDir(), `${parsed.id}.json`), JSON.stringify(parsed), "utf8");
  return parsed;
}

async function seedIfEmpty() {
  await ensureDir();
  const files = await readdir(gamesDir());
  if (files.some((name) => name.endsWith(".json"))) return;
  const seeds: Array<{ creatorName: string; game: GameSpec }> = [
    { creatorName: "StarkForge", game: nightDriver },
    { creatorName: "StarkForge", game: starHunter },
    { creatorName: "StarkForge", game: mossJumper },
    { creatorName: "StarkForge", game: jewelMatch },
    { creatorName: "StarkForge", game: fruitRush },
  ];
  const now = Date.now();
  for (const [index, seed] of seeds.entries()) {
    await writeGame({
      id: randomUUID(),
      created: now - (seeds.length - index) * 60_000,
      updated: now - (seeds.length - index) * 60_000,
      creatorName: seed.creatorName,
      contentHash: hashGame(seed.game),
      game: seed.game,
      likedBy: [],
      comments: [],
    });
  }
}

export async function listCatalog() {
  await seedIfEmpty();
  const files = (await readdir(gamesDir())).filter((name) => name.endsWith(".json"));
  const entries: PublishedGame[] = [];
  for (const file of files) {
    try {
      entries.push(publishedSchema.parse(JSON.parse(await readFile(path.join(gamesDir(), file), "utf8"))));
    } catch {
      // Skip corrupt files; the rest of the feed still loads.
    }
  }
  return entries.sort((a, b) => b.updated - a.updated).map(summary);
}

export async function getPublished(id: string) {
  await seedIfEmpty();
  try {
    return publishedSchema.parse(JSON.parse(await readFile(path.join(gamesDir(), `${id}.json`), "utf8")));
  } catch {
    return null;
  }
}

export async function publishGame(input: {
  game: GameSpec;
  creatorName: string;
  projectId?: string;
}) {
  if (!moderatePrompt(input.game.title, false).ok) throw new Error("title");
  if (!moderatePrompt(input.creatorName, false).ok) throw new Error("creator");
  const now = Date.now();
  return writeGame({
    id: randomUUID(),
    created: now,
    updated: now,
    creatorName: input.creatorName.trim(),
    projectId: input.projectId,
    contentHash: hashGame(input.game),
    game: gameSchema.parse(input.game),
    likedBy: [],
    comments: [],
  });
}

export async function setLike(id: string, visitorId: string, liked: boolean) {
  const entry = await getPublished(id);
  if (!entry) return null;
  const likedBy = new Set(entry.likedBy);
  if (liked) likedBy.add(visitorId);
  else likedBy.delete(visitorId);
  entry.likedBy = [...likedBy].slice(0, 5000);
  entry.updated = Date.now();
  return writeGame(entry);
}

export async function addComment(id: string, author: string, text: string) {
  if (!moderatePrompt(author, false).ok || !moderatePrompt(text).ok) throw new Error("moderation");
  const entry = await getPublished(id);
  if (!entry) return null;
  entry.comments = [
    ...entry.comments,
    { id: randomUUID(), author: author.trim(), text: text.trim(), created: Date.now() },
  ].slice(-200);
  entry.updated = Date.now();
  return writeGame(entry);
}

export async function setOnchain(id: string, onchain: z.infer<typeof onchainSchema>) {
  const entry = await getPublished(id);
  if (!entry) return null;
  if (entry.onchain) return entry;
  return writeGame({ ...entry, onchain });
}
