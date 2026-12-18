"use client";

import { useState } from "react";
import { AppHeader } from "@/components/AppHeader";
import { GamePreview } from "@/components/GamePreview";
import { demo, templates, type GameSpec, type PresetGame } from "@/lib/game";
import { fruitRush, jewelMatch, mossJumper, nightDriver, starHunter } from "@/games/custom/showcase";

const puzzle: PresetGame = {
  ...demo, templateId: "puzzle", theme: "space", title: templates.puzzle.title,
};
const flight: PresetGame = {
  ...demo, templateId: "flight", theme: "night", title: templates.flight.title,
};

export default function PreviewPage() {
  const [game, setGame] = useState<GameSpec>(demo);

  return (
    <>
      <AppHeader active="preview" />
      <main className="arcade">
        <div className="section-title flex-wrap">
          <h1>Oyun alanı</h1>
          <div className="modes flex-wrap">
            <button aria-pressed={game === demo} onClick={() => setGame(demo)}>Koşu</button>
            <button aria-pressed={game === flight} onClick={() => setGame(flight)}>Uçuş</button>
            <button aria-pressed={game === puzzle} onClick={() => setGame(puzzle)}>Hafıza</button>
            <button aria-pressed={game === starHunter} onClick={() => setGame(starHunter)}>Yıldız Avcısı · AI</button>
            <button aria-pressed={game === nightDriver} onClick={() => setGame(nightDriver)}>Gece Sürücüsü · AI</button>
            <button aria-pressed={game === mossJumper} onClick={() => setGame(mossJumper)}>Mantar Zıpla</button>
            <button aria-pressed={game === jewelMatch} onClick={() => setGame(jewelMatch)}>Mücevher Eşle</button>
            <button aria-pressed={game === fruitRush} onClick={() => setGame(fruitRush)}>Meyve Avı</button>
          </div>
        </div>
        <GamePreview spec={game} />
      </main>
    </>
  );
}
