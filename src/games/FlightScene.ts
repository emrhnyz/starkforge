import * as Phaser from "phaser";
import { templates } from "@/lib/game";
import { GameScene } from "./GameScene";

const { gravity, lift, difficulty } = templates.flight.slots;
const playerX = 150;
const radius = 15;
const gateWidth = 56;
const height = 400;

type Gate = {
  group: Phaser.GameObjects.Container;
  star: Phaser.GameObjects.Image;
  passed: boolean;
};

export class FlightScene extends GameScene {
  private bee!: Phaser.GameObjects.Image;
  private backdrop!: Phaser.GameObjects.TileSprite;
  private score!: Phaser.GameObjects.Text;
  private prompt!: Phaser.GameObjects.Text;
  private gates: Gate[] = [];
  private state: "ready" | "flying" | "over" = "ready";
  private velocity = 0;
  private best = 0;

  preload() {
    this.loadAssets(["bee_a", "bee_b", "gate_top", "gate_middle", "gate_bottom",
      "gem_blue", "star", "jump", "coin", "hurt"]);
  }

  create() {
    this.backdrop = this.landscape();
    this.bee = this.add.image(playerX, 200, "bee_a").setDisplaySize(56, 56).setFlipX(true).setDepth(3);
    this.score = this.label(92, 32, "", 18);
    this.prompt = this.label(310, 200, "Uçmak için dokun", 21);
    this.resetRound();
    this.input.on("pointerdown", this.flap, this);
    this.game.events.on("jump", this.flap, this);
    this.events.once("shutdown", () => this.game.events.off("jump", this.flap, this));
  }

  private resetRound() {
    for (const gate of this.gates) gate.group.destroy();
    this.gates = [];
    this.state = "ready";
    this.sdk.setScore(0);
    this.velocity = 0;
    this.bee.setY(200).setAngle(0);
    this.score.setText(`Puan 0   ·   En iyi ${this.best}`);
    this.addGate(438, 200);
    this.addGate(438 + difficulty[this.spec.difficulty].spacing, 154);
    this.status("Uçmak için dokun");
  }

  private flap() {
    if (this.state === "over") this.resetRound();
    if (this.state === "ready") {
      this.state = "flying";
      this.prompt.setVisible(false);
      this.status("Uçuş başladı · 0 puan");
    }
    this.velocity = lift;
    this.sdk.playSfx("jump");
  }

  private addGate(x: number, center: number) {
    const half = difficulty[this.spec.difficulty].opening / 2;
    const group = this.add.container(x, center);
    for (const direction of [-1, 1]) {
      const edge = direction * half;
      const cap = direction < 0 ? "gate_bottom" : "gate_top";
      const y = edge + direction * gateWidth / 2;
      group.add(this.add.tileSprite(0, edge + direction * (gateWidth + height / 2 - 1),
        gateWidth, height, "gate_middle").setTileScale(gateWidth / 64));
      group.add(this.add.image(0, y, cap).setDisplaySize(gateWidth, gateWidth));
      group.add(this.add.image(0, y, "gem_blue").setDisplaySize(30, 30));
    }
    const star = this.add.image(0, 0, "star").setDisplaySize(38, 38);
    group.add(star);
    this.gates.push({ group, star, passed: false });
  }

  update(time: number, delta: number) {
    if (this.state === "over") return;
    this.bee.setTexture(Math.floor(time / 95) % 2 ? "bee_a" : "bee_b");
    if (this.state === "ready") {
      this.bee.y = 200 + 7 * Math.sin(time / 280);
      return;
    }

    const { speed, spacing, opening } = difficulty[this.spec.difficulty];
    const dt = Math.min(delta, 50) / 1000;
    this.bee.y += this.velocity * dt + gravity * dt * dt / 2;
    this.velocity += gravity * dt;
    this.bee.angle = Phaser.Math.Clamp(this.velocity / 9, -23, 55);
    this.backdrop.tilePositionX += speed * dt * 0.2;
    if (this.bee.y <= radius || this.bee.y >= height - radius) return this.finish();

    for (const gate of this.gates) {
      gate.group.x -= speed * dt;
      const dx = gate.group.x - playerX;
      const clearance = opening / 2 - Math.abs(this.bee.y - gate.group.y);
      if (Math.abs(dx) < gateWidth / 2 + radius && clearance < radius) return this.finish();
      if (!gate.passed && dx < -gateWidth / 2 - radius) {
        gate.passed = true;
        gate.star.setVisible(false);
        const points = this.sdk.getScore() + 1;
        this.sdk.setScore(points);
        this.best = Math.max(this.best, points);
        this.score.setText(`Puan ${points}   ·   En iyi ${this.best}`);
        this.status(`Uçuş · ${points} puan`);
        this.sdk.playSfx("coin");
      }
    }
    if (this.gates[0].group.x < -gateWidth) this.gates.shift()?.group.destroy();
    const last = this.gates[this.gates.length - 1].group;
    if (last.x + spacing < 720 + gateWidth) {
      const limit = opening / 2 + gateWidth;
      const center = Phaser.Math.Clamp(last.y + Phaser.Math.Between(-85, 85), limit, height - limit);
      this.addGate(last.x + spacing, center);
    }
  }

  private finish() {
    this.state = "over";
    this.sdk.playSfx("hurt");
    const text = `${this.sdk.getScore()} puan · Tekrar uç`;
    this.prompt.setX(360).setText(text).setVisible(true);
    this.status(text);
    this.gameOver();
  }
}
