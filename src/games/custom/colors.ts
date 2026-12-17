const palette = new Map(Object.entries({
  red: "#ff4242", orange: "#ff961d", yellow: "#ffda48", green: "#40cc65",
  blue: "#388aff", cyan: "#00ffff", purple: "#a445ff", violet: "#9944ff",
  pink: "#ff69b4", magenta: "#ff00ff", white: "#ffffff", black: "#111111",
  gray: "#888888", grey: "#888888", gold: "#ffcf40", transparent: "#00000000",
}));

// Parse only known color literals. Never forward arbitrary CSS from the guest.
export function parsePaint(value: string) {
  const input = value.trim().toLowerCase();
  let hex = palette.get(input) ?? input;
  if (/^#[0-9a-f]{3,4}$/.test(hex)) {
    hex = "#" + [...hex.slice(1)].map((v) => v + v).join("");
  }
  if (/^#[0-9a-f]{6}([0-9a-f]{2})?$/.test(hex)) {
    return { hex: hex.slice(0, 7), opacity: hex.length === 9 ? parseInt(hex.slice(7), 16) / 255 : 1 };
  }
  const match = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*(\d*\.?\d+))?\s*\)$/.exec(input);
  if (!match) return null;
  const channels = match.slice(1, 4).map(Number);
  const opacity = Number(match[4] ?? 1);
  if (channels.some((n) => n > 255) || opacity > 1) return null;
  return { hex: "#" + channels.map((n) => n.toString(16).padStart(2, "0")).join(""), opacity };
}

// Map the colored areas onto a new hue and retain shading and neutral details.
export function recolor(pixels: Uint8ClampedArray, hex: string) {
  const target = [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16));
  for (let n = 0; n < pixels.length; n += 4) {
    if (!pixels[n + 3]) continue;
    const r = pixels[n], g = pixels[n + 1], b = pixels[n + 2];
    const high = Math.max(r, g, b), low = Math.min(r, g, b);
    if (high - low < 18) continue;
    for (let c = 0; c < 3; c++) pixels[n + c] = low + target[c] * (high - low) / 255;
  }
}
