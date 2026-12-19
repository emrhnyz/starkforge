import * as Phaser from "phaser";
import { createGameSDK } from "@starkforge/game-sdk";
import { assets, themes, type GameSpec } from "@/lib/game";

export const GAME_OVER_EVENT = "starkforge:game-over";

export abstract class GameScene extends Phaser.Scene {
  protected readonly sdk;
  protected readonly theme;

  constructor(protected readonly spec: GameSpec) {
    super(spec.templateId);
    this.theme = themes[spec.theme];
    this.sdk = createGameSDK({
      config: spec,
      resolveAsset: (id) => Object.hasOwn(assets, id) ? assets[id as keyof typeof assets] : null,
      playSfx: (id) => {
        if (this.cache.audio.exists(id)) this.sound.play(id, { volume: 0.35 });
      },
    });
  }

  protected loadAssets(ids: string[]) {
    for (const id of new Set([this.theme.bg, ...ids])) {
      const url = this.sdk.loadAsset(id);
      if (!url) throw new Error(`Unknown asset: ${id}`);
      if (url.endsWith(".ogg")) {
        if (this.sys.game.device.audio.ogg) this.load.audio(id, url);
      } else {
        this.load.image(id, url);
      }
    }
  }

  protected landscape() {
    this.cameras.main.setBackgroundColor(this.theme.sky);
    const bg = this.add.tileSprite(360, 200, 720, 400, this.theme.bg)
      .setTileScale(0.9).setTint(this.theme.tint);
    if (this.spec.theme === "space" || this.spec.theme === "night") {
      for (let i = 0; i < 52; i++) {
        this.add.circle((i * 137) % 720, (i * i * 17) % 184, i % 5 === 0 ? 2 : 1, 0xffffff, 0.8);
      }
    }
    return bg;
  }

  protected label(x: number, y: number, text: string, size = 20) {
    return this.add.text(x, y, text, {
      fontFamily: "Arial, sans-serif", fontSize: `${size}px`, fontStyle: "bold",
      color: "#ffffff", backgroundColor: "#101b32e6", padding: { x: 16, y: 9 },
    }).setOrigin(0.5).setDepth(10);
  }

  /** Ends a round: runs the SDK's onGameOver hooks and tells the host page the final score. */
  protected gameOver() {
    (this.sdk as unknown as { __emitGameOver?: () => void }).__emitGameOver?.();
    this.game.events.emit(GAME_OVER_EVENT, this.sdk.getScore());
  }

  protected status(text: string) {
    this.game.canvas.setAttribute("aria-label", text);
  }
}
