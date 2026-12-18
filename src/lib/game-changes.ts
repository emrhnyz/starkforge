import { parse, type AnyNode } from "acorn";
import { simple } from "acorn-walk";
import { difficultyNames, templateNames, themes, type GameSpec } from "./game";

export function settingsChanges(before: GameSpec, after: GameSpec) {
  const fields = (game: GameSpec) => ({
    Başlık: game.title,
    Tür: templateNames[game.templateId],
    Tema: themes[game.theme].name,
    Zorluk: difficultyNames[game.difficulty],
    Hedef: game.templateId === "custom" ? game.goal : "",
    Kontroller: game.templateId === "custom" ? game.controls : "",
  });
  const previous = fields(before);
  const next = fields(after);
  return (Object.keys(previous) as Array<keyof typeof previous>)
    .filter((label) => previous[label] !== next[label])
    .map((label) => ({ label, before: previous[label], after: next[label] }));
}

const labels = new Map([
  ["speed=", "Hız"],
  ["speed+=", "Hız artışı"],
  ["speed-=", "Hız düşüşü"],
  ["score+=", "Puan artışı"],
  ["score-=", "Puan kaybı"],
  ["lives=", "Can sayısı"],
  ["lives-=", "Can kaybı"],
  ["gravity=", "Yer çekimi"],
  ["jumpForce=", "Zıplama gücü"],
  ["spawnInterval=", "Oluşma aralığı"],
  ["cooldown=", "Bekleme süresi"],
]);
const inputs = new Map([
  ["left", "Sol"],
  ["right", "Sağ"],
  ["up", "Yukarı"],
  ["down", "Aşağı"],
  ["space", "Boşluk (basılı)"],
  ["press", "Boşluk"],
  ["tap", "Dokunma"],
  ["held", "Basılı tutma"],
  ["x", "İşaretçi X"],
  ["y", "İşaretçi Y"],
]);

type Literal = { start: number; end: number; value: number; label: string };
export type RuleChange = Literal & { key: string; previous?: number };

function property(node: AnyNode, base: string) {
  if (
    node.type === "MemberExpression" &&
    !node.computed &&
    node.object.type === "Identifier" &&
    node.object.name === base &&
    node.property.type === "Identifier"
  )
    return node.property.name;
}

// Only describe direct, unique literals. A syntactic match isn't a proof of gameplay equivalence.
function inspect(program: string) {
  const values = new Map<string, Literal | null>();
  const controls = new Set<string>();
  function record(key: string, label: string, node: AnyNode) {
    if (
      values.has(key) ||
      node.type !== "Literal" ||
      typeof node.value !== "number" ||
      !Number.isFinite(node.value)
    ) {
      values.set(key, null);
      return;
    }
    values.set(key, { label, start: node.start, end: node.end, value: node.value });
  }
  simple(parse(program, { ecmaVersion: 2022, allowReturnOutsideFunction: true }), {
    MemberExpression(node) {
      const name = inputs.get(property(node, "i") ?? "");
      if (name) controls.add(name);
    },
    AssignmentExpression({ left, operator, right }) {
      const key = property(left, "s") + operator;
      const label = labels.get(key);
      if (label) record(key, label, right);
    },
    BinaryExpression({ left, operator, right }) {
      if (
        (operator === ">" || operator === ">=") &&
        left.type === "BinaryExpression" &&
        left.operator === "-" &&
        left.left.type === "Identifier" &&
        left.left.name === "t" &&
        property(left.right, "s") === "lastSpawn"
      ) {
        record("lastSpawn" + operator, "Oluşma aralığı (sn)", right);
      }
    },
  });
  return { values, controls: [...controls].sort().join(", ") };
}

export function compareRules(before: string, after: string) {
  const rules: RuleChange[] = [];
  try {
    const original = inspect(before);
    const proposed = inspect(after);
    for (const [key, literal] of proposed.values) {
      const prior = original.values.get(key);
      if (!literal || prior === null || prior?.value === literal.value) continue;
      rules.push({ key, ...literal, previous: prior?.value });
    }
    const controls =
      original.controls === proposed.controls
        ? null
        : { before: original.controls, after: proposed.controls };
    return { rules, controls };
  } catch {
    // Older stored programs may not parse. The full source comparison remains available.
    return { rules: [], controls: null };
  }
}

export function restoreRules(proposal: string, rules: RuleChange[], selected: Set<string>) {
  // Offsets always refer to the untouched proposal, even after several user selections.
  let code = proposal;
  for (const rule of [...rules].sort((a, b) => b.start - a.start)) {
    if (rule.previous !== undefined && selected.has(rule.key)) {
      code = code.slice(0, rule.start) + String(rule.previous) + code.slice(rule.end);
    }
  }
  return code;
}
