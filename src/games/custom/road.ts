import type { GameObjects } from "phaser";

// Scrolling scenery only. Traffic, controls, collisions and scoring belong to the game.
export function drawRoad(g: GameObjects.Graphics, lanes: number, width: number, scroll: number) {
  const left = -width / 2;
  const stripe = (x: number, w: number, color: number, alpha = 1) =>
    g.fillStyle(color, alpha).fillRect(x - w / 2, -200, w, 400);

  stripe(0, 720, 0x090f20);
  stripe(0, width + 60, 0x101b32);
  stripe(0, width + 24, 0x35415a);
  stripe(0, width + 16, 0x121828);
  stripe(0, width, 0x252d42);
  const lane = width / lanes;
  const offset = ((scroll % 64) + 64) % 64;
  for (let n = 0; n < lanes; n++) {
    const x = left + (n + 0.5) * lane;
    stripe(x, lane * 0.69, 0x222a3d);
    stripe(x, lane * 0.32, 0x252d42);
    if (n === 0) continue;
    g.fillStyle(0xc4d5ed, 0.84);
    for (let y = offset - 264; y < 200; y += 64) g.fillRect(x - lane/2 - 2, y, 4, 32);
  }
  for (const side of [-1, 1]) {
    const edge = width / 2;
    stripe(side * (edge - 4), 3, 0xffc86b);
    stripe(side * (edge + 10), 2, 0x91a7cd);
    for (let y = offset - 264; y < 200; y += 64) {
      g.fillStyle(0xd9e9ff).fillRect(side * (edge + 10) - 3, y, 6, 12);
    }
    for (let y = ((scroll % 160) + 160) % 160 - 320; y < 260; y += 160) {
      const x = side * (edge + 24);
      for (let r = 52; r >= 8; r -= 8) g.fillStyle(0x6abfff, 0.08).fillCircle(x, y, r);
      g.fillStyle(0xbeefff).fillRoundedRect(x - 3, y - 11, 6, 22, 3);
    }
  }
}
