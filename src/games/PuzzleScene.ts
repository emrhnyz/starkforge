import * as Phaser from "phaser";
import { templates } from "@/lib/game";
import { GameScene } from "./GameScene";

const slots = templates.puzzle.slots;
type Card = {
  face: Phaser.GameObjects.Image;
  cover: Phaser.GameObjects.Text;
  background: Phaser.GameObjects.Rectangle;
};

export class PuzzleScene extends GameScene {
  private first?: Card;
  private locked = false;
  private matched = 0;
  private moves = 0;
  private hud!: Phaser.GameObjects.Text;
  private get pairs() { return slots.pairs[this.spec.difficulty]; }

  preload() {
    this.loadAssets([...slots.faces.slice(0, this.pairs), "coin", "select"]);
  }

  create() {
    this.first = undefined;
    this.locked = false;
    this.matched = this.moves = 0;
    this.landscape();
    this.add.rectangle(360, 200, 720, 400, 0x0a1530, 0.32);
    this.hud = this.label(360, 27, "", 18);
    this.progress();
    const faces = slots.faces.slice(0, this.pairs);
    const deck = Phaser.Utils.Array.Shuffle([...faces, ...faces]);
    const cols = this.pairs === 3 ? 3 : 4;
    const rows = deck.length / cols;
    const size = Math.min(120, Math.floor(336 / rows));
    deck.forEach((id, i) => {
      const x = 360 + (i % cols - (cols - 1) / 2) * size;
      const y = 222 + (Math.floor(i / cols) - (rows - 1) / 2) * size;
      const background = this.add.rectangle(x, y, size - 9, size - 9, 0x182746)
        .setStrokeStyle(2, 0x91b6e4).setInteractive({ useHandCursor: true });
      const face = this.add.image(x, y, id).setDisplaySize(size * 0.69, size * 0.69).setVisible(false);
      const cover = this.add.text(x, y, "?", { font: "bold 34px Arial", color: "#78f6cc" }).setOrigin(0.5);
      const card = { background, face, cover };
      background.on("pointerdown", () => this.flip(card));
    });
  }

  private progress() {
    const text = `${this.matched} / ${this.pairs} çift   ·   ${this.moves} hamle`;
    this.hud.setText(text);
    this.status(text);
  }

  private flip(card: Card) {
    if (this.locked || card.face.visible) return;
    this.sdk.playSfx("select");
    card.face.setVisible(true);
    card.cover.setVisible(false);
    card.background.setFillStyle(0xffffff);
    const other = this.first;
    if (!other) {
      this.first = card;
      return;
    }
    this.first = undefined;
    this.moves++;
    if (other.face.texture.key === card.face.texture.key) {
      this.sdk.playSfx("coin");
      this.matched++;
      for (const c of [card, other]) c.background.setFillStyle(0xb0ffda);
    } else {
      this.locked = true;
      this.time.delayedCall(730, () => {
        for (const c of [card, other]) {
          c.face.setVisible(false);
          c.cover.setVisible(true);
          c.background.setFillStyle(0x182746);
        }
        this.locked = false;
      });
    }
    this.progress();
    if (this.matched === this.pairs) {
      this.sdk.setScore(Math.max(10, this.pairs * 100 - (this.moves - this.pairs) * 10));
      const text = `${this.sdk.getScore()} puan · Tekrar oyna`;
      this.status(text);
      this.gameOver();
      this.label(360, 220, text, 24).setInteractive({ useHandCursor: true })
        .once("pointerdown", () => this.scene.restart());
    }
  }
}
