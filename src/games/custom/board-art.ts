import type { GameObjects } from "phaser";
import type { GameFrame } from "./protocol";

type Card = Extract<GameFrame["items"][number], { kind: "card" }>;

export function drawCard(g: GameObjects.Graphics, { w, h, open, matched, focused }: Card) {
  const x = -w / 2, y = -h / 2, r = Math.min(12, w / 6, h / 6);
  if (w < 12 || h < 12) return;
  const rim = matched ? 0x6ff2bd : open ? 0xdceaff : 0x8895fc;
  g.fillStyle(0x060921, 0.42).fillRoundedRect(x, y + 5, w, h, r);
  g.fillStyle(rim).fillRoundedRect(x, y, w, h, r);
  g.fillStyle(matched ? 0x185749 : open ? 0xf5f9ff : 0x3947a1)
    .fillRoundedRect(x + 2, y + 2, w - 4, h - 5, r - 2);
  if (!open) {
    g.lineStyle(1, 0xafbbff, 0.52).strokeRoundedRect(x + 5, y + 5, w - 10, h - 10, r / 2);
    const d = Math.min(w, h) * 0.23;
    g.fillStyle(0x96abff).fillTriangle(0, -d, -d * 0.8, 0, d * 0.8, 0);
    g.fillStyle(0x6378de).fillTriangle(0, d, -d * 0.8, 0, d * 0.8, 0);
    g.fillStyle(0xe0ebff).fillTriangle(0, -d, -d * 0.8, 0, 0, 0);
  }
  if (focused) g.lineStyle(3, 0xffd76d).strokeRoundedRect(x - 2, y - 2, w + 4, h + 4, r + 2);
}

export function drawLedge(g: GameObjects.Graphics, width: number) {
  const w = Math.max(24, width), x = -w / 2;
  g.fillStyle(0x060d18, 0.35).fillRoundedRect(x + 3, 4, w, 12, 4);
  g.fillStyle(0x3a2a1d).fillRoundedRect(x, 0, w, 18, 4);
  g.fillStyle(0x6fba63).fillRoundedRect(x, -5, w, 10, 5);
  g.fillStyle(0x92e07d, 0.9).fillRoundedRect(x + 3, -4, w - 6, 4, 3);
  for (let n = 8; n < w - 6; n += 18) {
    g.fillStyle(0x2d2118).fillRect(x + n, 5, 3, 10);
  }
}
