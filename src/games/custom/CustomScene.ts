import * as Phaser from "phaser";
import { GameScene } from "../GameScene";
import { idleInput, sounds, sprites, type GameFrame, type GameInput } from "./protocol";
import { startWorker } from "./worker-client";
import { recolor } from "./colors";
import { drawCard, drawLedge } from "./board-art";
import { drawRoad } from "./road";

const keyMap = {
  ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right",
  ArrowUp: "up", KeyW: "up", ArrowDown: "down", KeyS: "down",
  Space: "space", Enter: "space",
} as const;
const pressKey = {
  left: "leftPress", right: "rightPress", up: "upPress", down: "downPress",
} as const;

export class CustomScene extends GameScene {
  private worker?: ReturnType<typeof startWorker>;
  private state: "loading" | "ready" | "playing" | "over" | "error" = "loading";
  private keys: GameInput = { ...idleInput };
  private busy = true;
  private elapsed = 0;
  private replay = false;
  private lastSound = 0;
  private banner!: Phaser.GameObjects.Text;
  private points!: Phaser.GameObjects.Text;
  private images: Phaser.GameObjects.Image[] = [];
  private labels: Phaser.GameObjects.Text[] = [];
  private shapes: Phaser.GameObjects.Graphics[] = [];
  private paints = 0;

  preload() {
    this.loadAssets([...sprites, ...sounds]);
  }

  create() {
    if (this.spec.templateId !== "custom") return;
    if (this.spec.theme === "space") {
      this.add.tileSprite(360, 200, 720, 400, "galaxy").setTint(0x756ad6);
      for (let n = 0; n < 95; n++) {
        this.add.circle((n * 173) % 720, (n * n * 17) % 400, n % 7 ? 1 : 1.5, 0xddf4ff, 0.25 + (n % 5) * 0.14);
      }
    } else this.landscape();
    this.points = this.label(66, 27, "Puan 0", 17).setDepth(500);
    this.banner = this.label(360, 200, "Oyun hazırlanıyor…", 21).setDepth(501);
    this.input.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
      this.track(pointer);
      this.keys.held = true;
      if (this.state === "playing") this.keys.tap = true;
      else this.startRound();
    });
    this.input.on("pointermove", this.track, this);
    this.input.on("pointerup", () => { this.keys.held = false; });
    this.input.on("pointerupoutside", () => { this.keys.held = false; });
    this.game.events.on("custom-key", this.key, this);
    const cleanup = () => {
      this.game.events.off("custom-key", this.key, this);
      this.worker?.stop();
    };
    this.events.once("shutdown", cleanup);
    this.events.once("destroy", cleanup);
    this.boot();
  }

  private boot() {
    if (this.spec.templateId !== "custom") return;
    this.worker?.stop();
    this.busy = true;
    this.state = "loading";
    this.elapsed = 0;
    this.keys = { ...idleInput };
    this.worker = startWorker((response) => {
      if (response.type === "error") {
        this.state = "error";
        this.show("Oyun durdu · Düzenle veya geri al");
      } else if (response.type === "frame") {
        this.busy = false;
        this.renderFrame(response.frame);
      }
    });
    this.worker.send({ type: "boot", program: this.spec.program });
  }

  private show(text: string) {
    this.banner.setText(text).setVisible(true);
    this.status(text);
  }

  private startRound() {
    if (this.state === "over") {
      this.replay = true;
      return this.boot();
    }
    if (this.state !== "ready") return;
    this.state = "playing";
    this.banner.setVisible(false);
    this.status("Oyun başladı · 0 puan");
  }

  private track(pointer: Phaser.Input.Pointer) {
    this.keys.x = Phaser.Math.Clamp(pointer.x, 0, 720);
    this.keys.y = Phaser.Math.Clamp(pointer.y, 0, 400);
  }

  private key(code: keyof typeof keyMap | "blur", down: boolean) {
    if (code === "blur") {
      this.keys = { ...idleInput };
      return;
    }
    const key = keyMap[code];
    if (!key) return;
    if (down && key === "space" && this.state !== "playing") return this.startRound();
    this.keys[key] = down;
    if (down && key === "space") this.keys.press = true;
    if (down && key in pressKey) this.keys[pressKey[key as keyof typeof pressKey]] = true;
  }

  update(_time: number, delta: number) {
    if (this.state !== "playing") return;
    this.elapsed = Math.min(0.05, this.elapsed + delta / 1000);
    if (this.busy || this.elapsed < 1 / 65) return;
    this.busy = true;
    this.worker?.send({ type: "tick", dt: this.elapsed, input: this.keys });
    this.elapsed = 0;
    this.keys.tap = this.keys.press = false;
    this.keys.leftPress = this.keys.rightPress = this.keys.upPress = this.keys.downPress = false;
  }

  private paintedTexture(id: string, color?: string) {
    if (!color) return id;
    const key = `paint:${id}:${color}`;
    if (this.textures.exists(key)) return key;
    // Bound dynamic textures even if a program cycles through random colors.
    if (this.paints >= 32) return id;
    const source = this.textures.get(id).getSourceImage() as HTMLImageElement;
    const w = Math.min(source.width, 256), h = Math.min(source.height, 256);
    const texture = this.textures.createCanvas(key, w, h);
    if (!texture) return id;
    this.paints++;
    const ctx = texture.getContext();
    ctx.drawImage(source, 0, 0, w, h);
    const pixels = ctx.getImageData(0, 0, w, h);
    recolor(pixels.data, color);
    ctx.putImageData(pixels, 0, 0);
    texture.refresh();
    return key;
  }

  private renderFrame(frame: GameFrame) {
    // Reuse Phaser objects across frames. Only validated drawing data crosses the worker boundary.
    let images = 0, labels = 0, shapes = 0;
    let topLeft = false, topRight = false, hasScore = false, hasRoad = false;
    frame.items.forEach((item, index) => {
      const depth = 1 + index;
      if (item.kind === "sprite") {
        const image = this.images[images++] ??= this.add.image(0, 0, item.id);
        const key = this.paintedTexture(item.id, item.tint?.hex);
        image.setTexture(key).setAlpha(item.alpha * (item.tint?.opacity ?? 1))
          .setPosition(item.x, item.y).setDisplaySize(item.w, item.h)
          .setAngle(item.angle).setDepth(depth).setVisible(true);
      } else if (item.kind === "text") {
        if (labels >= 24) return;
        const label = this.labels[labels++] ??= this.add.text(0, 0, "", {
          fontFamily: "Arial", fontStyle: "bold", stroke: "#0d172b", strokeThickness: 3,
        }).setOrigin(0.5);
        const value = item.value.replace(/[\r\n\t]/g, " ");
        hasScore ||= /^(skor|puan|score)\s*[:\d]/i.test(value);
        if (label.text !== value) label.setText(value);
        if (label.style.fontSize !== `${item.size}px`) label.setFontSize(item.size);
        if (label.style.color !== item.color.hex) label.setColor(item.color.hex);
        label.setAlpha(item.alpha * item.color.opacity);
        label.setScale(Math.min(1, 700 / Math.max(1, label.width))).setVisible(true).setDepth(depth);
        const padX = label.displayWidth / 2 + 8;
        const padY = label.displayHeight / 2 + 6;
        label.setPosition(Phaser.Math.Clamp(item.x, padX, 720 - padX), Phaser.Math.Clamp(item.y, padY, 400 - padY));
        if (label.y - padY < 50) {
          topLeft ||= label.x - padX < 140;
          topRight ||= label.x + padX > 580;
        }
      } else {
        if (item.kind === "road" && hasRoad) return;
        const graphics = this.shapes[shapes++] ??= this.add.graphics();
        graphics.clear().setVisible(true).setDepth(depth).setPosition(item.x, item.y)
          .setAngle(item.kind === "beam" ? item.angle : 0);
        if (item.kind === "road") {
          hasRoad = true;
          drawRoad(graphics, item.lanes, item.w, item.scroll);
          return;
        }
        if (item.kind === "card") {
          drawCard(graphics, item);
          return;
        }
        if (item.kind === "ledge") {
          drawLedge(graphics, item.w);
          return;
        }
        const color = parseInt(item.color.hex.slice(1), 16);
        const alpha = item.alpha * item.color.opacity;
        graphics.fillStyle(color, alpha);
        switch (item.kind) {
          case "circle": graphics.fillCircle(0, 0, item.r); break;
          case "ellipse": graphics.fillEllipse(0, 0, item.w, item.h); break;
          case "box": graphics.fillRect(-item.w / 2, -item.h / 2, item.w, item.h); break;
          case "triangle":
            graphics.fillTriangle(0, 0, item.x2 - item.x, item.y2 - item.y, item.x3 - item.x, item.y3 - item.y);
            break;
          case "marker":
            graphics.fillRoundedRect(-item.w/2, -item.h/2, item.w, item.h, Math.min(item.w, item.h) / 4);
            graphics.fillStyle(0xffffff, alpha * 0.5).fillEllipse(0, -item.h/6, item.w/2, item.h/4);
            break;
          case "beam":
          case "glow":
            // Overlapping translucent layers taper off toward the outer edge.
            graphics.fillStyle(color, alpha / 10);
            for (let n = 12; n > 0; n--) {
              const k = n / 12;
              if (item.kind === "glow") graphics.fillCircle(0, 0, item.r * k);
              else graphics.fillTriangle(0, 0, -item.w*k/2, -item.h*k, item.w*k/2, -item.h*k);
            }
            break;
        }
      }
    });
    for (let i = images; i < this.images.length; i++) this.images[i].setVisible(false);
    for (let i = labels; i < this.labels.length; i++) this.labels[i].setVisible(false);
    for (let i = shapes; i < this.shapes.length; i++) this.shapes[i].setVisible(false);

    const changed = frame.score !== this.sdk.getScore();
    this.sdk.setScore(frame.score);
    this.points.setText(`Puan ${frame.score}`).setX(topLeft ? 645 : 75).setVisible(!hasScore && !(topLeft && topRight));
    if (this.state === "loading") {
      this.state = "ready";
      if (this.replay) return this.startRound();
      this.show("▶  Oyuna başla");
      return;
    }
    if (frame.sounds.length && this.time.now - this.lastSound > 75) {
      this.lastSound = this.time.now;
      this.sdk.playSfx(frame.sounds[0]);
    }
    if (changed) this.status(`Oyun · ${frame.score} puan`);
    if (frame.won !== null) {
      this.state = "over";
      this.worker?.stop();
      this.show(`${frame.won ? "Kazandın!" : "Oyun bitti"} · ${frame.score} puan · Tekrar oyna`);
      this.gameOver();
    }
  }
}
