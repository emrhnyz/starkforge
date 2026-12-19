import * as Phaser from "phaser";
import { GameScene } from "../GameScene";
import { templates } from "@/lib/game";

const floor = 340;
const heroX = 120;
const slots = templates.runner.slots;

export class RunnerScene extends GameScene {
  private hero!: Phaser.GameObjects.Image;
  private ground!: Phaser.GameObjects.TileSprite;
  private background!: Phaser.GameObjects.TileSprite;
  private hud!: Phaser.GameObjects.Text;
  private banner!: Phaser.GameObjects.Container;
  private hazards: Phaser.GameObjects.Image[] = [];
  private coins: Phaser.GameObjects.Image[] = [];
  private state: "ready" | "running" | "over" = "ready";
  private distance = 0;
  private collected = 0;
  private velocity = 0;

  preload() {
    this.loadAssets([this.theme.tile, slots.playerAssetId, slots.obstacleAssetId,
      "hero_walk_a", "hero_walk_b", "hero_jump", "hero_hit", "coin_gold", "jump", "coin", "hurt"]);
  }

  create() {
    this.background = this.landscape();
    this.ground = this.add.tileSprite(360, floor, 720, 60, this.theme.tile).setOrigin(0.5, 0);
    this.hero = this.add.image(heroX, floor, slots.playerAssetId).setOrigin(0.5, 1).setDisplaySize(88, 88);
    this.hud = this.label(80, 38, "Skor  0");
    this.input.on("pointerdown", this.action, this);
    this.game.events.on("jump", this.action, this);
    this.events.once("shutdown", () => this.game.events.off("jump", this.action, this));
    this.resetRound();
  }

  private resetRound() {
    this.distance = this.velocity = this.collected = 0;
    this.sdk.setScore(0);
    this.hud.setText("Skor  0");
    this.hero.setTexture(slots.playerAssetId).setY(floor);
    for (const item of [...this.hazards, ...this.coins]) item.destroy();
    this.hazards = [];
    this.coins = [];
    this.spawn(468);
    this.showBanner("Oyuna başla");
    this.state = "ready";
  }

  private showBanner(text: string) {
    this.banner?.destroy();
    const width = text.length > 15 ? 340 : 224;
    const panel = this.add.graphics().fillStyle(0x10182c, 0.95)
      .fillRoundedRect(-width / 2, -31, width, 62, 16)
      .fillStyle(0x74f6cd).fillTriangle(-width / 2 + 24, -10, -width / 2 + 24, 10, -width / 2 + 40, 0);
    const caption = this.add.text(13, 0, text, {
      fontFamily: "Arial, sans-serif", fontSize: "22px", fontStyle: "bold",
    }).setOrigin(0.5);
    this.banner = this.add.container(360, 157, [panel, caption]).setDepth(20);
    this.status(text);
  }

  private action() {
    if (this.state === "over") this.resetRound();
    if (this.state === "ready") {
      this.banner.destroy();
      this.state = "running";
      this.status("Koşu başladı");
    } else if (this.hero.y >= floor) {
      this.velocity = slots.jumpVelocity;
      this.sdk.playSfx("jump");
    }
  }

  private spawn(x: number) {
    this.hazards.push(this.add.image(x, floor, slots.obstacleAssetId).setOrigin(0.5, 1).setDisplaySize(54, 54));
    for (const dx of [-66, 0, 66]) {
      this.coins.push(this.add.image(x + dx, floor - (dx ? 109 : 137), "coin_gold").setDisplaySize(35, 35));
    }
  }

  update(_time: number, delta: number) {
    if (this.state !== "running") return;
    const { speed, gap } = slots.difficulty[this.spec.difficulty];
    const dt = Math.min(delta, 50) / 1000;
    const step = speed * dt;
    this.distance += step;
    this.ground.tilePositionX += step;
    this.background.tilePositionX += step * 0.19;
    this.hero.y += this.velocity * dt + slots.gravity * dt * dt / 2;
    this.velocity += slots.gravity * dt;
    if (this.hero.y >= floor) {
      this.hero.y = floor;
      this.velocity = 0;
    }
    const walking = Math.floor(this.distance / 34) % 2 ? "hero_walk_a" : "hero_walk_b";
    this.hero.setTexture(this.hero.y < floor ? "hero_jump" : walking);

    for (const h of this.hazards) {
      h.x -= step;
      if (Math.abs(h.x - heroX) < 39 && this.hero.y > floor - 37) {
        this.state = "over";
        this.sdk.playSfx("hurt");
        this.hero.setTexture("hero_hit");
        this.showBanner(`${this.sdk.getScore()} puan · Tekrar oyna`);
        this.gameOver();
        return;
      }
    }
    if (this.hazards[0].x < -40) this.hazards.shift()?.destroy();
    const last = this.hazards.at(-1);
    if (!last || last.x < 820 - gap) this.spawn(820 + Phaser.Math.Between(0, 80));

    this.coins = this.coins.filter((coin) => {
      coin.x -= step;
      if (Math.abs(coin.x - heroX) < 32 && Math.abs(coin.y - this.hero.y + 33) < 44) {
        this.collected++;
        this.sdk.playSfx("coin");
      } else if (coin.x > -20) return true;
      coin.destroy();
      return false;
    });
    this.sdk.setScore(this.distance / 10 + this.collected * 10);
    this.hud.setText(`Skor  ${this.sdk.getScore()}`);
  }
}
