import { expect, test } from "@playwright/test";
import nightDrive from "./fixtures/night-drive.json";

test("runner starts on demand, retries, and never hijacks typing", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/create");
  const canvas = page.locator("canvas");
  await expect(canvas).toHaveAttribute("aria-label", "Oyuna başla");
  await canvas.click();
  await expect(canvas).toHaveAttribute("aria-label", "Koşu başladı");
  await expect(canvas).toHaveAttribute("aria-label", /puan · Tekrar oyna/);
  await canvas.click();
  await expect(canvas).toHaveAttribute("aria-label", "Koşu başladı");
  await page.getByRole("button", { name: "Yeniden başlat" }).click();
  await expect(canvas).toHaveAttribute("aria-label", "Oyuna başla");
  const prompt = page.locator("#idea");
  await prompt.pressSequentially("easy ice runner");
  await expect(prompt).toHaveValue("easy ice runner");
  await expect(canvas).toHaveAttribute("aria-label", "Oyuna başla");
  await page.locator(".game-canvas").press("Space");
  await expect(canvas).toHaveAttribute("aria-label", "Koşu başladı");
  expect(errors).toEqual([]);
});

test("generate, play two cards, edit, undo, reject and preserve preview", async ({ page }) => {
  await page.goto("/create");
  const input = page.getByRole("textbox");
  const canvas = page.locator("canvas");
  await input.fill("Uzayda kolay bulmaca");
  await input.press("Enter");
  await expect(canvas).toHaveAttribute("aria-label", "0 / 3 çift   ·   0 hamle");
  const box = (await canvas.boundingBox())!;
  for (const x of [240, 360]) {
    await canvas.click({ position: { x: box.width * x / 720, y: box.height * 162 / 400 } });
  }
  await expect(canvas).toHaveAttribute("aria-label", /1 hamle/);
  await input.fill("Daha zor olsun");
  await input.press("Enter");
  await expect(page.getByText("Zorluk", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Öneriyi kabul et" }).click();
  await expect(canvas).toHaveAttribute("aria-label", /0 \/ 8 çift/);
  await page.getByRole("button", { name: "Geri al" }).click();
  await expect(canvas).toHaveAttribute("aria-label", /0 \/ 3 çift/);
  await input.fill("Mario yap");
  await input.press("Enter");
  await expect(page.getByText(/Telifli içerik/)).toBeVisible();
  await expect(canvas).toHaveAttribute("aria-label", /0 \/ 3 çift/);
});

test("503 keeps the edit intact and offers manual fallback and local demo", async ({ page }) => {
  const choices: string[] = [];
  await page.route("**/api/generate", async (route) => {
    const { choice, prompt, previous } = route.request().postDataJSON();
    expect(prompt).toBe("Daha zor olsun");
    expect(previous.templateId).toBe("puzzle");
    choices.push(choice);
    if (choice === "local") return route.continue();
    return route.fulfill({
      status: 503,
      json: { error: "Servis kullanılamıyor (503)", retry: choice === "primary" ? "fallback" : "local" },
    });
  });
  await page.goto("/create");
  await page.getByRole("button", { name: "Kozmik hafıza" }).click();
  const input = page.getByRole("textbox");
  await input.fill("Daha zor olsun");
  await input.press("Enter");
  const fallback = page.getByRole("button", { name: /Flash-Lite/ });
  await expect(fallback).toBeVisible();
  expect(choices).toEqual(["primary"]);
  await expect(input).toHaveValue("Daha zor olsun");
  await expect(page.locator("canvas")).toHaveAttribute("aria-label", /0 \/ 3 çift/);
  await fallback.click();
  const local = page.getByRole("button", { name: /Yerel demoyla/ });
  await expect(local).toBeVisible();
  await expect(fallback).toHaveCount(0);
  await local.click();
  await page.getByRole("button", { name: "Öneriyi kabul et" }).click();
  await expect(page.locator("canvas")).toHaveAttribute("aria-label", /0 \/ 8 çift/);
  expect(choices).toEqual(["primary", "fallback", "local"]);
});

test("flight prompt swaps the scene, midair taps score, and errors keep the game", async ({ page }) => {
  const start = new Date("2026-12-17T12:00:00Z");
  await page.clock.install({ time: start });
  await page.goto("/create");
  const input = page.getByRole("textbox");
  await input.fill("flappy bird benzeri bi oyun yap");
  await input.press("Enter");
  const canvas = page.locator("canvas");
  await expect(canvas).toHaveAttribute("aria-label", "Uçmak için dokun");
  await page.clock.pauseAt(new Date(start.getTime() + 60_000));
  await page.locator(".game-canvas").focus();
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press("Space");
    await page.clock.runFor(576);
  }
  await expect(canvas).toHaveAttribute("aria-label", /Uçuş · 1 puan/);
  await page.clock.runFor(1100);
  await expect(canvas).toHaveAttribute("aria-label", "1 puan · Tekrar uç");
  await page.keyboard.press("Space");
  await expect(canvas).toHaveAttribute("aria-label", "Uçuş başladı · 0 puan");
  await page.clock.resume();
  await input.fill("Bunu satranç oyununa çevir");
  await input.press("Enter");
  await expect(page.getByText(/Bu isteği uygulayamadım/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Yıldız Geçidi" })).toBeVisible();
});

test("mobile fits all templates and responds to touch", async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 375, height: 812 }, hasTouch: true });
  await page.goto("http://127.0.0.1:3107/preview");
  const canvas = page.locator("canvas");
  await expect(canvas).toHaveAttribute("aria-label", "Oyuna başla");
  await canvas.tap();
  await expect(canvas).toHaveAttribute("aria-label", "Koşu başladı");
  await page.getByRole("button", { name: "Hafıza" }).tap();
  await expect(canvas).toHaveAttribute("aria-label", /0 \/ 6 çift/);
  await page.getByRole("button", { name: "Uçuş" }).tap();
  await expect(canvas).toHaveAttribute("aria-label", "Uçmak için dokun");
  await canvas.tap();
  await expect(canvas).toHaveAttribute("aria-label", "Uçuş başladı · 0 puan");
  await page.getByRole("button", { name: /Yıldız Avcısı/ }).tap();
  await expect(canvas).toHaveAttribute("aria-label", /Oyuna başla/, { timeout: 15000 });
  await canvas.tap();
  await expect(canvas).toHaveAttribute("aria-label", "Oyun başladı · 0 puan");
  await page.getByRole("button", { name: /Gece Sürücüsü/ }).tap();
  await expect(canvas).toHaveAttribute("aria-label", /Oyuna başla/);
  await canvas.tap();
  const bounds = (await canvas.boundingBox())!;
  await canvas.tap({ position: { x: bounds.width * 0.75, y: bounds.height * 0.6 } });
  await expect(canvas).toHaveAttribute("aria-label", /Oyun bitti · [67] puan · Tekrar oyna/);
  await page.getByRole("button", { name: /Mantar Zıpla/ }).tap();
  await expect(canvas).toHaveAttribute("aria-label", /Oyuna başla/);
  await page.getByRole("button", { name: /Mücevher Eşle/ }).tap();
  await expect(canvas).toHaveAttribute("aria-label", /Oyuna başla/);
  await page.getByRole("button", { name: /Meyve Avı/ }).tap();
  await expect(canvas).toHaveAttribute("aria-label", /Oyuna başla/);
  expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true);
  await page.close();
});

test("generated mechanics run, edit, replay and survive a rejected replacement", async ({ page }) => {
  const original = {
    templateId: "custom", title: "Yıldız avı", goal: "İki yıldız topla.", controls: "Dokun veya boşluğa bas.",
    theme: "space", difficulty: "easy",
    program: `if(i.press || i.tap) s.score++; sprite("star", i.x, i.y, 40, 40); if(s.score>=2) finish(true);`,
  };
  let requests = 0;
  await page.route("**/api/generate", async (route) => {
    const { previous } = route.request().postDataJSON();
    requests++;
    if (requests === 1) expect(previous).toBeUndefined();
    else expect(previous).toEqual(original);
    const game = requests === 1 ? original : {
      ...original, goal: "Bir yıldız topla.", program: requests === 2
        ? original.program.replace(">=2", ">=1") : `sprite("star", 10, 10, 20, 20); if(i.tap) throw Error("bad game");`,
    };
    await route.fulfill({ json: { game, mode: "gemini", model: "gemini-3.1-flash-lite" } });
  });
  await page.goto("/create");
  const input = page.getByRole("textbox");
  const canvas = page.locator("canvas");
  await input.fill("Yıldızları toplayalım");
  await input.press("Enter");
  await expect(canvas).toHaveAttribute("aria-label", /▶\s+Oyuna başla/, { timeout: 15000 });
  await canvas.click();
  await canvas.click();
  await expect(canvas).toHaveAttribute("aria-label", /Oyun · 1 puan/);
  await page.keyboard.press("Space");
  await expect(canvas).toHaveAttribute("aria-label", /Kazandın! · 2 puan/);
  await canvas.click();
  await expect(canvas).toHaveAttribute("aria-label", /başladı · 0 puan/);
  await input.fill("Bir yıldız yeterli olsun");
  await input.press("Enter");
  await expect(page.locator(".instructions")).toContainText("Bir yıldız topla");
  await page.getByRole("button", { name: "Öneriyi kabul et" }).click();
  await expect(canvas).toHaveAttribute("aria-label", /Oyuna başla/);
  await canvas.click();
  await canvas.click();
  await expect(canvas).toHaveAttribute("aria-label", /Kazandın! · 1 puan/);
  await page.getByRole("button", { name: "Geri al" }).click();
  await expect(page.locator(".instructions")).toContainText("İki yıldız topla");
  await input.fill("Bir bonus ekle");
  await input.press("Enter");
  await expect(page.getByText(/denemeyi geçemedi/)).toBeVisible();
  await expect(page.locator(".instructions")).toContainText("İki yıldız topla");
  expect(requests).toBe(4);
  await expect(input).toHaveValue("Bir bonus ekle");
});

test("an invalid game is repaired once on the same model, then played", async ({ page }) => {
  const calls: Array<Record<string, unknown>> = [];
  const broken = `sprite("car_purple",360,320,40,76); if(i.tap) missingLight();`;
  const prompt = "Dört şeritli gece yolunda farları açık mor arabam olsun";
  await page.route("**/api/generate", async (route) => {
    const body = route.request().postDataJSON();
    calls.push(body);
    const program = !body.repair ? broken : `
      road(4,t*150,400);
      shadow(310,326,50,80); beam(298,285,80,140); beam(322,285,80,140);
      glow(298,285,16); sprite("car_purple",310,320,40,76);
      sprite("car_green",410,120,40,76);
      if(i.tap){ s.score++; burst(320,285); }
    `;
    await route.fulfill({ json: {
      mode: "gemini", model: "gemini-4-hydrogen",
      game: { templateId: "custom", title: "Gece yolu", difficulty: "normal", theme: "night",
        goal: "Trafikten kaç.", controls: "Dokunarak ilerle.", program },
    } });
  });
  await page.goto("/create");
  const input = page.getByRole("textbox");
  await input.fill(prompt);
  await input.press("Enter");
  const canvas = page.locator("canvas");
  await expect(page.getByRole("heading", { name: "Gece yolu" })).toBeVisible({ timeout: 15000 });
  await expect(canvas).toHaveAttribute("aria-label", /▶\s+Oyuna başla/);
  expect(calls).toEqual([
    { prompt, choice: "primary" },
    { prompt, choice: "primary", repair: { program: broken, issue: { reason: "execution", frame: 1, field: "missingLight" } } },
  ]);
  await canvas.click();
  await canvas.click();
  await expect(canvas).toHaveAttribute("aria-label", /1 puan/);
});

test("projects have separate URLs, persistent prompts and reversible changes", async ({ page }) => {
  await page.goto("/create");
  const input = page.locator("#idea");
  await input.fill("Uzayda kolay bulmaca");
  await input.press("Enter");
  await expect(page).toHaveURL(/\/create\?project=[\da-f-]+$/);
  const first = page.url();
  await input.fill("Daha zor olsun");
  await input.press("Enter");
  await page.getByRole("button", { name: "Öneriyi kabul et" }).click();
  await expect(page.getByRole("log")).toContainText("Sürüm 2");
  await page.getByRole("button", { name: "Yeni oyun" }).click();
  await page.getByRole("button", { name: "Yıldız Geçidi" }).click();
  await expect(page.locator("canvas")).toHaveAttribute("aria-label", "Uçmak için dokun");
  expect(page.url()).not.toEqual(first);
  await page.reload();
  await page.getByRole("button", { name: "Projelerim" }).click();
  await expect(page.locator(".project-card")).toHaveCount(2);
  await page.locator(".project-card").filter({ hasText: "Hafıza" }).click();
  await expect(page).toHaveURL(first);
  await expect(page.getByRole("log")).toContainText("Daha zor olsun");
  await expect(page.locator("canvas")).toHaveAttribute("aria-label", /0 \/ 8 çift/);
  await page.getByRole("button", { name: "Geri al", exact: true }).click();
  await page.reload();
  await expect(page.locator("canvas")).toHaveAttribute("aria-label", /0 \/ 3 çift/);
  await input.fill("Orman teması olsun");
  await input.press("Enter");
  await expect(page.getByText(/sonraki kayıtların yerini/)).toBeVisible();
  await page.getByRole("button", { name: "Vazgeç" }).click();
  await expect(input).toHaveValue("Orman teması olsun");
  await page.getByRole("button", { name: "Yinele" }).click();
  await expect(page.locator("canvas")).toHaveAttribute("aria-label", /0 \/ 8 çift/);
  await page.goBack();
  await expect(page.locator(".project-card")).toHaveCount(2);
  await page.goForward();
  await expect(page.getByRole("log")).toContainText("Daha zor olsun");
  await page.getByRole("link", { name: "Stüdyo" }).click();
  await expect(page.locator(".project-card")).toHaveCount(2);
  await page.getByRole("link", { name: "Keşfet" }).click();
  await expect(page.getByRole("heading", { name: /Topluluğun/ })).toBeVisible();
});

test("mobile editor validates both virtual files, saves locally and undoes without API calls", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  let calls = 0;
  await page.route("**/api/generate", async (route) => {
    calls++;
    await route.fulfill({ json: { mode: "gemini", game: {
      templateId: "custom", title: "Ay ışığı", goal: "Yıldızları topla.", controls: "Dokunarak topla.",
      theme: "space", difficulty: "normal",
      program: `sprite("star",360,200,50,50);if(i.tap)s.score++;`,
    } } });
  });
  await page.goto("/create");
  await page.locator("#idea").fill("Yıldızları toplayalım");
  await page.locator("#idea").press("Enter");
  await page.getByRole("button", { name: "Dosyalar" }).click();
  const code = page.getByRole("textbox", { name: "game.js içeriği" });
  await page.getByRole("button", { name: "Biçimlendir" }).click();
  await expect(code).toHaveValue(/\n/);
  const apply = page.getByRole("button", { name: "Uygula ve oyna" });
  await code.fill(`sprite("star",360,200,50,50); if(i.tap){ s.score+=4;`);
  await apply.click();
  await expect(page.getByText(/yazım hatası/)).toBeVisible();
  await code.fill(`sprite("star",360,200,50,50); if(i.tap) s.score+=4;`);
  await page.getByRole("button", { name: "game.json" }).click();
  const json = page.getByRole("textbox", { name: "game.json içeriği" });
  const initial = await json.inputValue();
  await json.fill("{");
  await apply.click();
  await expect(page.getByText(/geçerli bir JSON değil/)).toBeVisible();
  await json.fill(initial.replace("Ay ışığı", "Dört yıldız"));
  expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true);
  await apply.click();
  await expect(page.getByRole("heading", { name: "Dört yıldız" })).toBeVisible();
  await page.reload();
  const canvas = page.locator("canvas");
  await expect(canvas).toHaveAttribute("aria-label", /▶\s+Oyuna başla/);
  await canvas.click();
  await canvas.click();
  await expect(canvas).toHaveAttribute("aria-label", /4 puan/);
  await page.getByRole("button", { name: "Geri al", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Ay ışığı" })).toBeVisible();
  expect(calls).toBe(1);
});

test("explore feed opens a published game, likes and comments without studio", async ({ page }) => {
  await page.goto("/explore");
  await expect(page.getByRole("heading", { name: /Topluluğun/ })).toBeVisible();
  const card = page.locator(".feed-card").first();
  await expect(card).toBeVisible();
  await card.getByRole("link", { name: "Oyna" }).click();
  await expect(page).toHaveURL(/\/play\/[\da-f-]+$/);
  await expect(page.locator("canvas")).toHaveAttribute("aria-label", /Oyuna başla|Uçmak|çift/, { timeout: 15000 });
  await page.getByRole("button", { name: /Beğen/ }).click();
  await expect(page.getByRole("button", { name: /Beğenildi/ })).toBeVisible();
  await page.getByLabel("Görünen adın").fill("Testçi");
  await page.getByLabel("Yorumun").fill("Güzel tempo");
  await page.getByRole("button", { name: "Gönder" }).click();
  await expect(page.getByText("Güzel tempo")).toBeVisible();
  await page.getByRole("link", { name: "Keşfet" }).first().click();
  await expect(page.locator(".feed-card").first()).toContainText("1");
});

test("studio publish creates an immutable public play page", async ({ page }) => {
  page.on("dialog", (dialog) => dialog.accept("Yayıncı"));
  await page.goto("/create");
  await page.locator("#idea").fill("Uzayda kolay bulmaca");
  await page.locator("#idea").press("Enter");
  await expect(page).toHaveURL(/project=/);
  await page.getByRole("button", { name: "Yayınla" }).click();
  const link = page.getByRole("link", { name: "Herkese açık sayfayı aç" });
  await expect(link).toBeVisible();
  const href = await link.getAttribute("href");
  expect(href).toMatch(/^\/play\/[\da-f-]+$/);
  await page.goto(href!);
  await expect(page.getByRole("heading", { level: 1, name: /Hafıza|Kozmik/ })).toBeVisible();
  await expect(page.getByText("@Yayıncı")).toBeVisible();
});

test("mobile review keeps the original until approval and restores only the unwanted speed edit", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  let calls = 0;
  await page.route("**/api/generate", async (route) => {
    const { previous } = route.request().postDataJSON();
    if (previous) expect(previous).toEqual(nightDrive[0]);
    calls++;
    await route.fulfill({ json: {
      mode: "gemini", model: "gemini-3.1-flash-lite", game: nightDrive[previous ? 1 : 0],
    } });
  });
  await page.goto("/create");
  const input = page.locator("#idea");
  await input.fill("Gece mor arabayla trafikten kaçayım");
  await input.press("Enter");
  await expect(page).toHaveURL(/project=/);
  const saved = () => page.evaluate(() => {
    const id = new URL(location.href).searchParams.get("project");
    return JSON.parse(localStorage.getItem("starkforge.project.v1:" + id)!);
  });
  const initial = await saved();
  const prompt = "Üç can ekle, iki saniye dokunulmaz olayım.";
  await input.fill(prompt);
  await input.press("Enter");
  const accept = page.getByRole("button", { name: "Öneriyi kabul et" });
  await expect(accept).toBeVisible();
  await expect(page.getByText("5 → 2")).toBeVisible();
  await expect(page.locator(".instructions")).toContainText("3 canın var");
  await page.getByRole("button", { name: "Sürüm 1" }).click();
  await expect(page.locator(".instructions")).toContainText("Mor arabanla");
  await page.getByRole("button", { name: "Yeni öneri" }).click();
  await expect(page.locator("canvas")).toHaveAttribute("aria-label", /Oyuna başla/);
  await page.locator("canvas").click();
  await expect(page.locator("canvas")).toHaveAttribute("aria-label", /Oyun başladı/);
  await page.getByText("game.js · Kod farkları").click();
  await expect(page.locator(".review-code")).toContainText("s.speed += 2;");
  expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true);
  expect(await saved()).toEqual(initial);
  await page.getByRole("button", { name: "Vazgeç" }).click();
  await expect(input).toHaveValue(prompt);
  await expect(page.locator(".instructions")).toContainText("Mor arabanla");
  expect(await saved()).toEqual(initial);
  await input.press("Enter");
  await page.getByRole("button", { name: "Eski değeri koru (5)" }).click();
  await expect(page.getByText(/5 \(korundu\)/)).toBeVisible();
  expect(await saved()).toEqual(initial);
  await accept.click();
  await expect(page.getByRole("log")).toContainText("Sürüm 2");
  await page.reload();
  await expect(page.locator(".instructions")).toContainText("3 canın var");
  const updated = await saved();
  expect(updated.revisions).toHaveLength(2);
  expect(updated.revisions[1].game.program).toBe(nightDrive[1].program.replace("speed+=2", "speed+=5"));
  await page.getByRole("button", { name: "Geri al", exact: true }).click();
  await expect(page.locator(".instructions")).toContainText("Mor arabanla");
  expect(calls).toBe(3);
});
