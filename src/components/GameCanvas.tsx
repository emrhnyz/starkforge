"use client";

import { useEffect, useRef, useState } from "react";
import type { Game } from "phaser";
import type { GameSpec } from "@/lib/game";

type Props = { spec: GameSpec; muted: boolean; onGameOver?: (score: number) => void };

export function GameCanvas({ spec, muted, onGameOver }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const game = useRef<Game | null>(null);
  const [error, setError] = useState(false);
  const mute = useRef(muted);
  const gameOver = useRef(onGameOver);

  useEffect(() => {
    gameOver.current = onGameOver;
  }, [onGameOver]);

  useEffect(() => {
    mute.current = muted;
    if (game.current?.sound) game.current.sound.mute = muted;
  }, [muted]);

  useEffect(() => {
    let cancelled = false;
    async function boot() {
      const scenes = {
        custom: () => import("@/games/custom/CustomScene").then((m) => m.CustomScene),
        runner: () => import("@/games/mini-runner/RunnerScene").then((m) => m.RunnerScene),
        puzzle: () => import("@/games/PuzzleScene").then((m) => m.PuzzleScene),
        flight: () => import("@/games/FlightScene").then((m) => m.FlightScene),
      };
      const [Phaser, Scene, { GAME_OVER_EVENT }] = await Promise.all([
        import("phaser"),
        scenes[spec.templateId](),
        import("@/games/GameScene"),
      ]);
      if (!host.current || cancelled) return;
      game.current = new Phaser.Game({
        type: Phaser.AUTO, width: 720, height: 400, parent: host.current,
        scene: new Scene(spec), input: { keyboard: false }, banner: false,
        scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
        callbacks: { postBoot: (instance) => { instance.sound.mute = mute.current; } },
      });
      game.current.events.on(GAME_OVER_EVENT, (score: number) => gameOver.current?.(score));
    }
    boot().catch((reason) => {
      if (!cancelled) {
        console.error(reason);
        setError(true);
      }
    });
    return () => {
      cancelled = true;
      game.current?.destroy(true);
      game.current = null;
    };
  }, [spec]);

  return (
    <div
      ref={host}
      className="game-canvas"
      tabIndex={0}
      role="group"
      aria-label={spec.title}
      onPointerDown={(event) => event.currentTarget.focus({ preventScroll: true })}
      onBlur={() => game.current?.events.emit("custom-key", "blur", false)}
      onKeyUp={(event) => game.current?.events.emit("custom-key", event.code, false)}
      onKeyDown={(event) => {
        if (spec.templateId === "custom") {
          if (/^(Arrow(Up|Down|Left|Right)|Space|Enter|Key[WASD])$/.test(event.code)) {
            event.preventDefault();
            if (!event.repeat) game.current?.events.emit("custom-key", event.code, true);
          }
        } else if (spec.templateId !== "puzzle" && ["Space", "ArrowUp", "Enter"].includes(event.code)) {
          event.preventDefault();
          if (!event.repeat) game.current?.events.emit("jump");
        }
      }}
    >
      {error && <p role="alert">Oyun yüklenemedi. Yeniden başlatmayı dene.</p>}
    </div>
  );
}
