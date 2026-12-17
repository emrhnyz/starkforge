import { expect, test } from "@playwright/test";

test("runner starts on demand, retries, and never hijacks typing", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  const canvas = page.locator("canvas");
  await expect(canvas).toHaveAttribute("aria-label", "Oyuna başla");
  await canvas.click();
  await expect(canvas).toHaveAttribute("aria-label", "Koşu başladı");
  await expect(canvas).toHaveAttribute("aria-label", /puan · Tekrar oyna/);
  await canvas.click();
  await expect(canvas).toHaveAttribute("aria-label", "Koşu başladı");
  await page.getByRole("button", { name: "Yeniden başlat" }).click();
  await expect(canvas).toHaveAttribute("aria-label", "Oyuna başla");
  const prompt = page.getByRole("textbox");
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
