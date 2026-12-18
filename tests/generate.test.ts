import assert from "node:assert/strict";
import { test } from "node:test";
import { access, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { assets, demo, gameSchema, templates, themes } from "../src/lib/game";
import { mockGenerate } from "../src/lib/mock-generate";
import { moderatePrompt } from "../src/lib/moderation";
import { generateGemini, GeminiError } from "../src/lib/gemini";
import { validProgram } from "../src/lib/validate-program";
import { loadProjects, revise, saveProject } from "../src/lib/projects";
import { createRuntime, GameFault } from "../src/games/custom/runtime";
import { recolor } from "../src/games/custom/colors";
import { idleInput } from "../src/games/custom/protocol";
import { POST } from "../src/app/api/generate/route";
import { compareRules, restoreRules } from "../src/lib/game-changes";
import { playtest } from "../src/games/custom/playtest";
import { fruitRush, jewelMatch, mossJumper, nightDriver, starHunter } from "../src/games/custom/showcase";
import { addComment, getPublished, listCatalog, publishGame, setLike } from "../src/lib/catalog";
import nightDrive from "./fixtures/night-drive.json";
import genreLive from "./fixtures/genre-live.json";

test("catalog publishes immutable snapshots with likes and comments", async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), "starkforge-catalog-"));
  const previous = process.env.STARKFORGE_CATALOG_DIR;
  process.env.STARKFORGE_CATALOG_DIR = dir;
  t.after(async () => {
    if (previous === undefined) delete process.env.STARKFORGE_CATALOG_DIR;
    else process.env.STARKFORGE_CATALOG_DIR = previous;
    await rm(dir, { recursive: true, force: true });
  });
  const published = await publishGame({ game: demo, creatorName: "Emir" });
  assert.equal((await listCatalog())[0].title, demo.title);
  const visitor = "00000000-0000-4000-8000-000000000099";
  await setLike(published.id, visitor, true);
  await addComment(published.id, "Ada", "Çok akıcı olmuş");
  const entry = await getPublished(published.id);
  assert.equal(entry?.likedBy.length, 1);
  assert.equal(entry?.comments[0].text, "Çok akıcı olmuş");
  assert.equal(entry?.contentHash, published.contentHash);
  assert.equal(entry?.game.title, demo.title);
});

test("shared helpers and genre samples stay playable under the expanded preflight", async () => {
  for (const game of [nightDriver, starHunter, mossJumper, jewelMatch, fruitRush, ...Object.values(genreLive)]) {
    assert.equal(validProgram(game.program), true, game.title);
    assert.equal(await playtest(game.program), null, game.title);
  }
  const stuckTap = await playtest(`if(i.tap){} sprite("star",360,200,40,40);`);
  assert.equal(stuckTap?.reason, "stuck");
  assert.equal(stuckTap?.field, "tap");

  // Mentions left/right but never moves anything.
  assert.equal(
    (await playtest(`if(i.left||i.right){} sprite("hero_idle",120,300,50,50);`))?.reason,
    "stuck",
  );
});

test("rule comparison ignores comments, strings and ambiguous assignments and restores exact positions", () => {
  const before = "s.speed+=150; s.score+=7; if(t-s.lastSpawn>1.5 && i.tap) return;";
  const after = `// s.speed+=5;
    const note="s.score+=5"; s.speed += 2; s.score+=120; if(t-s.lastSpawn>3 && i.press) return;`;
  const { rules, controls } = compareRules(before, after);
  assert.deepEqual(controls, { before: "Dokunma", after: "Boşluk" });
  assert.deepEqual(rules.map(r => r.previous), [150, 7, 1.5]);
  assert.equal(restoreRules(after, rules, new Set(rules.map(r => r.key))),
    after.replace("+= 2", "+= 150").replace("+=120", "+=7").replace(">3", ">1.5"));
  assert.deepEqual(compareRules("s.speed+=1; s.speed+=5", "s.speed+=2").rules, []);
  assert.deepEqual(compareRules("s.speed+=1", "s.speed+=2; s.speed+=dt").rules, []);
});

test("recorded Gemini edit: three lives with the original acceleration, scoring, traffic and steering", async () => {
  const [original, proposal] = nightDrive.map(game => game.program);
  const { rules, controls } = compareRules(original, proposal);
  assert.equal(controls, null);
  const changed = rules.filter(rule => rule.previous !== undefined);
  assert.deepEqual(changed.map(r => [r.key, r.previous, r.value]), [["speed+=", 5, 2]]);
  const corrected = restoreRules(proposal, rules, new Set(["speed+="]));
  assert.equal(corrected, proposal.replace("s.speed+=2", "s.speed+=5"));

  async function drive(code: string, collisions: boolean) {
    // Deterministic traffic in the guest VM only. Lane 1 hits the player, lane 3 misses.
    const game = await createRuntime(`Math.random=()=>${collisions ? 0.35 : 0.85};\n${code}`);
    const hits: number[] = [];
    const frames = [];
    try {
      for (let n = 0; n < 220; n++) {
        const input = collisions ? idleInput : { ...idleInput, left: n === 3, tap: n === 15, x: 650 };
        const { score, items, sounds, won } = game.tick(input, 0.05);
        if (sounds.includes("hurt")) hits.push(n);
        // The edited HUD and draw order differ; compare road motion, steering, traffic and lights.
        frames.push({
          score,
          road: items.find(item => item.kind === "road"),
          cars: items.filter(item => item.kind === "sprite"),
          lights: items.filter(item => item.kind === "beam"),
        });
        if (won !== null) return { frames, hits, won };
      }
      return { frames, hits, won: null };
    } finally {
      game.dispose();
    }
  }
  const safe = await drive(original, false);
  assert.ok(safe.frames.at(-1)!.score >= 50);
  const edited = await drive(corrected, false);
  assert.equal(edited.frames.length, safe.frames.length);
  safe.frames.forEach((frame, n) => assert.deepEqual(edited.frames[n], frame, `Frame ${n}`));
  const single = await drive(original, true);
  const triple = await drive(corrected, true);
  assert.equal(single.won, false);
  assert.equal(single.hits.length, 1);
  assert.equal(triple.won, false);
  assert.equal(triple.hits.length, 3);
  assert.equal(triple.hits[0], single.hits[0]);
  assert.ok(triple.hits.slice(1).every((n, i) => n - triple.hits[i] >= 40));
});

test("revisions persist per game and editing after undo branches from the selected revision", () => {
  const initial = revise(undefined, { game: demo, prompt: "Koşu", source: "Demo" }, "primary");
  const other = revise(undefined, initial.revisions[0], "primary");
  assert.notEqual(initial.id, other.id);
  const edited = revise(initial, { ...initial.revisions[0], prompt: "Hızlandır" }, "fallback");
  const branch = revise({ ...edited, cursor: 0 }, { ...initial.revisions[0], prompt: "Yavaşlat" }, "fallback");
  assert.equal(branch.id, initial.id);
  assert.deepEqual(branch.revisions.map((r) => r.prompt), ["Koşu", "Yavaşlat"]);
  const data = new Map<string, string>();
  const storage: Storage = {
    get length() { return data.size; },
    key: (n: number) => [...data.keys()][n] ?? null,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
    removeItem: (key: string) => data.delete(key),
    clear: () => data.clear(),
  };
  saveProject(storage, branch);
  data.set("starkforge.project.v1:bad", "{");
  assert.deepEqual(loadProjects(storage), { projects: [branch], invalid: true });
  data.set("starkforge.game.v1", JSON.stringify({ ...authored, templateId: "custom" }));
  assert.equal(loadProjects(storage).projects.length, 2);
  assert.equal(loadProjects(storage).projects.length, 2);
  assert.equal(data.has("starkforge.game.v1"), false);
});

test("Turkish generate and edit retain unspecified fields", () => {
  const game = mockGenerate("Karlı dağlarda kolay bir hafıza oyunu");
  assert.ok(game);
  assert.deepEqual(game, { theme: "ice", templateId: "puzzle", difficulty: "easy", title: "Buz Tepeleri · Hafıza" });
  assert.deepEqual(mockGenerate("Zorlaştır", game), { ...game, difficulty: "hard" });
  assert.equal(mockGenerate("Zıplayan karakter")?.theme, "meadow");
  assert.equal(mockGenerate("Ormanda hızlı bir koşu")?.difficulty, "hard");
  assert.equal(moderatePrompt("MARİO yap").ok, false);
  assert.equal(gameSchema.safeParse({ ...demo, url: "/other" }).success, false);
});

test("flight intent changes mechanics, not just the title; edits retain the scene", () => {
  const game = mockGenerate("flappy bird benzeri bi oyun yap", demo);
  assert.ok(game);
  assert.equal(game.templateId, "flight");
  assert.equal(game.title, "Yıldız Geçidi");
  assert.equal(mockGenerate("Dokununca yükselen bir kuş yap")?.templateId, "flight");
  assert.deepEqual(mockGenerate("Buz temalı ve daha zor olsun", game), {
    ...game, theme: "ice", difficulty: "hard",
  });
  assert.equal(mockGenerate("Koşu oyununa çevir", game)?.templateId, "runner");
  assert.equal(mockGenerate("Araba yarışı yap", demo), null);
  assert.equal(mockGenerate("Bilmediğin bir oyun türü yap"), null);
});

test("every preset has local manifest assets", async () => {
  for (const entry of Object.values(assets)) await access(path.join("public", entry));
  for (const theme of Object.values(themes)) {
    assert.ok(assets[theme.bg] && assets[theme.tile]);
  }
  for (const id of templates.puzzle.slots.faces) assert.ok(Object.hasOwn(assets, id));
  assert.ok(templates.puzzle.slots.pairs.hard <= new Set(templates.puzzle.slots.faces).size);
});

const authored = {
  title: "Kırmızı Ralli", theme: "night", difficulty: "normal",
  goal: "Bitiş çizgisini geç.", controls: "Sağ okla ilerle.",
  program: `if (first) s.x = 100;
    if (i.right) { s.x += dt * 200; s.score++; }
    sprite("car_red", s.x, 100, 30, 50);
    if(s.x >= 120) finish(true);`,
};

test("isolated gameplay persists state, handles input and finishes", async () => {
  assert.equal(validProgram(authored.program), true);
  assert.equal(validProgram("if(first){"), false);
  assert.equal(validProgram("} function other(){"), false);
  const game = await createRuntime(authored.program);
  try {
    const right = { ...idleInput, right: true };
    assert.equal(game.tick(idleInput, 0).items[0].x, 100);
    assert.equal(game.tick(right, 0.05).items[0].x, 110);
    const last = game.tick(right, 0.05);
    assert.equal(last.score, 2);
    assert.equal(last.won, true);
  } finally {
    game.dispose();
  }
});

test("game runtime bounds work and accepts only local drawing and sound IDs", async () => {
  for (const code of [
    "while(true){}",
    "sprite('https://example.com/car.png',0,0,10,10)",
    "sprite('../missing',0,0,10,10)",
    "beam(0,0,10,100,'#fff',2)",
    "sfx('unknown')",
    "circle(NaN,10,20,'#ffffff')",
    "for(let n=0;n<221;n++) box(1,2,3,4,'#ffffff')",
  ]) {
    const game = await createRuntime(code);
    try {
      assert.throws(() => game.tick(idleInput, 0));
    } finally {
      game.dispose();
    }
  }
});

test("road lanes align to centered vehicles and full-screen fills cover the board", async () => {
  const game = await createRuntime(`
    box(0,0,W,H,"#112");
    const centers=road(4,t*100,400);
    for(const x of centers) sprite("car_blue",x,100,40,72);
  `);
  try {
    const frame = game.tick(idleInput, 0);
    assert.deepEqual([frame.items[0].x, frame.items[0].y], [360, 200]);
    assert.equal(frame.items[1].kind, "road");
    assert.deepEqual(frame.items.slice(2).map(item => item.x), [210,310,410,510]);
  } finally {
    game.dispose();
  }
});

test("night road: tint, fallback shapes, translucent lights and bounded particles", async () => {
  const pixels = new Uint8ClampedArray([240, 60, 0, 255, 245, 245, 245, 255]);
  recolor(pixels, "#aa00ff");
  assert.deepEqual([...pixels], [160, 0, 240, 255, 245, 245, 245, 255]);
  const game = await createRuntime(`
    sprite("car_purple",310,330,40,72);
    sprite("traffic_sign",600,20,40,40,0,"#ffee44");
    triangle(300,290,270,200,330,200,"rgba(255,255,180,0.3)");
    beam(300,290,70,120,"#ffff0080");
    glow(300,290,20,"#fff");
    shadow(310,334,44,76);
    if(first) burst(310,330,"#ff8800",100);
  `);
  try {
    const { items } = game.tick(idleInput, 0);
    const car = items[0];
    assert.ok(car.kind === "sprite" && car.id === "car_red" && car.tint?.hex === "#a445ff");
    assert.equal(items[1].kind, "marker");
    assert.ok(items[2].kind === "triangle" && items[2].color.opacity === 0.3);
    assert.equal(items.length, 26);
    for (let n = 0; n < 11; n++) game.tick(idleInput, 0.05);
    assert.equal(game.tick(idleInput, 0.05).items.length, 6);
  } finally {
    game.dispose();
  }
});

test("motion, collision and actionable preflight diagnostics", async () => {
  const game = await createRuntime(`
    if(first) s.p={x:100,y:100,vx:100};
    move(s.p,dt,200);
    s.p.x=clamp(approach(s.p.x,200,5),100,180);
    if(overlap(s.p.x,s.p.y,10,10,110,101,10,10) && touches(0,0,5,8,0,3)) s.score++;
    box(s.p.x,s.p.y,10,10,i.tap ? "invalid" : "#ff0");
    if(i.press) missingAction();
  `);
  try {
    const frame = game.tick(idleInput, 0.05);
    assert.equal(frame.items[0].x, 110);
    assert.equal(frame.items[0].y, 100.5);
    assert.equal(frame.score, 1);
    assert.throws(() => game.tick({ ...idleInput, tap: true }, 0), (e) =>
      e instanceof GameFault && e.field === "items.0.color");
    assert.throws(() => game.tick({ ...idleInput, press: true }, 0), (e) =>
      e instanceof GameFault && e.field === "missingAction");
  } finally {
    game.dispose();
  }
});

function interaction(text: string, status = "completed") {
  return Response.json({
    status,
    steps: [
      { type: "thought" },
      { type: "model_output", content: [{ type: "text", text }] },
    ],
  });
}

test("Gemini uses one stateless Interactions request per edit", async (t) => {
  const previous = gameSchema.parse({ ...authored, templateId: "custom" });
  const edited = { ...authored, difficulty: "hard", program: authored.program.replace("120", "550") };
  const fetchMock = t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(url, "https://generativelanguage.googleapis.com/v1beta/interactions");
    assert.equal(new Headers(init.headers).get("x-goog-api-key"), "test-key");
    assert.equal(init.method, "POST");
    const body = JSON.parse(String(init.body));
    assert.equal(body.model, "gemini-4-hydrogen");
    assert.equal(body.store, false);
    assert.equal(body.response_format.mime_type, "application/json");
    assert.equal(body.response_format.schema.type, "object");
    assert.deepEqual(JSON.parse(body.input), { prompt: "Zorlaştır", previous });
    return interaction(JSON.stringify({ game: edited }));
  });
  assert.deepEqual(await generateGemini("test-key", "Zorlaştır", previous), { ...edited, templateId: "custom" });
  assert.equal(fetchMock.mock.callCount(), 1);
});

test("repair sends original prompt and scoped diagnostics with the failed program", async (t) => {
  const repair = { issue: { reason: "drawing" as const, frame: 7, field: "items.0.color" }, program: authored.program };
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    assert.deepEqual(JSON.parse(body.input), { prompt: "Mor araba", repair });
    assert.equal(body.model, "gemini-3.1-flash-lite");
    return interaction(JSON.stringify({ game: authored }));
  });
  assert.ok(await generateGemini("test-key", "Mor araba", undefined, "fallback", repair));
});

test("Gemini rejects incomplete, invalid and out-of-scope output without retries", async (t) => {
  const responses = [
    interaction('{"game":null}'),
    interaction(JSON.stringify({ game: demo }), "incomplete"),
    interaction("not JSON"),
    interaction(JSON.stringify({ game: { ...demo, theme: "unknown" } })),
    interaction(JSON.stringify({ game: { ...demo, code: "not allowed" } })),
    new Response("private provider error", { status: 429 }),
  ];
  const fetchMock = t.mock.method(globalThis, "fetch", async () => responses.shift());
  const generate = () => generateGemini("test-key", "Koşu oyunu");
  assert.equal(await generate(), null);
  for (let i = 0; i < 4; i++) await assert.rejects(generate);
  await assert.rejects(generate, (e) => e instanceof GeminiError && e.status === 429 && !e.message.includes("private"));
  assert.equal(fetchMock.mock.callCount(), 6);
});

test("a 503 requires explicit fallback", async (t) => {
  const requests: string[] = [];
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    const { model } = JSON.parse(String(init.body));
    requests.push(model);
    return model === "gemini-4-hydrogen"
      ? new Response("", { status: 503 })
      : interaction(JSON.stringify({ game: authored }));
  });
  const run = (choice: "primary" | "fallback") => generateGemini("fake", "Oyun", demo, choice);
  await assert.rejects(run("primary"), (e) => e instanceof GeminiError && e.status === 503);
  assert.deepEqual(requests, ["gemini-4-hydrogen"]);
  assert.deepEqual(await run("fallback"), { ...authored, templateId: "custom" });
  assert.deepEqual(requests, ["gemini-4-hydrogen", "gemini-3.1-flash-lite"]);
});

test("local development has no app quota but still reports provider limits", async (t) => {
  const env = process.env;
  t.after(() => { process.env = env; });
  process.env = { ...env, NODE_ENV: "development", MOCK_AI: "0", GEMINI_API_KEY: "fake" };
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () => {
    if (++calls === 102) return new Response(null, { status: 429 });
    return interaction(JSON.stringify({ game: authored }));
  });
  const submit = () => POST(new Request("http://localhost/api/generate", {
    method: "POST",
    headers: { "content-type": "application/json", host: "localhost", origin: "http://localhost" },
    body: JSON.stringify({ prompt: "Araba yarışı yap" }),
  }));
  for (let n = 0; n < 101; n++) {
    assert.equal((await submit()).status, 200);
  }
  const limited = await submit();
  assert.equal(limited.status, 429);
  assert.match((await limited.json()).error, /Gemini/);
  assert.equal(calls, 102);
});
