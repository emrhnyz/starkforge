import { z } from "zod";
import { gameSchema, generatedSchema } from "./game";

const prefix = "starkforge.project.v1:";
const oldKey = "starkforge.game.v1";
export const revisionLimit = 20;

const revisionSchema = z.strictObject({
  game: gameSchema,
  prompt: z.string().max(500),
  source: z.string().max(64),
});
const projectSchema = z
  .strictObject({
    id: z.uuid(),
    updated: z.number().int().nonnegative().max(8640000000000000),
    model: z.enum(["primary", "fallback"]),
    revisions: z.array(revisionSchema).min(1).max(revisionLimit),
    cursor: z.number().int().nonnegative(),
  })
  .refine((value) => value.cursor < value.revisions.length);

export type Project = z.infer<typeof projectSchema>;
export type Revision = z.infer<typeof revisionSchema>;

export function revise(project: Project | undefined, revision: Revision, model: Project["model"]): Project {
  const previous = project?.revisions.slice(0, project.cursor + 1) ?? [];
  const revisions = [...previous, revision].slice(-revisionLimit);
  return {
    id: project?.id ?? crypto.randomUUID(),
    model,
    updated: Date.now(),
    revisions,
    cursor: revisions.length - 1,
  };
}

export function saveProject(storage: Storage, project: Project) {
  storage.setItem(prefix + project.id, JSON.stringify(projectSchema.parse(project)));
}

export function loadProjects(storage: Storage) {
  const projects: Project[] = [];
  let invalid = false;
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key?.startsWith(prefix)) continue;
    try {
      const project = projectSchema.parse(JSON.parse(storage.getItem(key) ?? "null"));
      if (key === prefix + project.id) projects.push(project);
      else invalid = true;
    } catch {
      invalid = true;
    }
  }
  const legacy = storage.getItem(oldKey);
  if (legacy) {
    try {
      const game = generatedSchema.parse(JSON.parse(legacy));
      const imported = revise(undefined, { game, prompt: "", source: "Önceki kayıt" }, "primary");
      // Use the same ID if migration is repeated by another tab.
      imported.id = "00000000-0000-4000-8000-000000000001";
      if (!storage.getItem(prefix + imported.id)) {
        saveProject(storage, imported);
        projects.push(imported);
      }
      storage.removeItem(oldKey);
    } catch {
      invalid = true;
    }
  }
  return { projects: projects.sort((a, b) => b.updated - a.updated), invalid };
}
