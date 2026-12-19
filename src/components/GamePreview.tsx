"use client";

import { useEffect, useRef, useState } from "react";
import { Gamepad2, Maximize, Minimize, RotateCcw, Volume2, VolumeX } from "lucide-react";
import { difficultyNames, templateNames, templates, type GameSpec } from "@/lib/game";
import { GameCanvas } from "./GameCanvas";

type Props = { spec: GameSpec; tools?: React.ReactNode; onGameOver?: (score: number) => void };

export function GamePreview({ spec, tools, onGameOver }: Props) {
  const [round, setRound] = useState(0);
  const [muted, setMuted] = useState(true);
  const [expanded, setExpanded] = useState(false);
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!expanded) return;
    const exit = (e: KeyboardEvent) => { if (e.key === "Escape") setExpanded(false); };
    document.addEventListener("keydown", exit);
    return () => document.removeEventListener("keydown", exit);
  }, [expanded]);

  return (
    <section ref={panel} className={`panel preview ${expanded ? "expanded" : ""}`} aria-label="Önizleme">
      <div className="toolbar">
        <span className="eyebrow"><span className="live" /> Önizleme</span>
        <div className="tools">
          {!expanded && tools}
          <button aria-label={muted ? "Sesi aç" : "Sesi kapat"} onClick={() => setMuted(!muted)}>
            {muted ? <VolumeX /> : <Volume2 />}
          </button>
          <button aria-label="Yeniden başlat" onClick={() => setRound(round + 1)}><RotateCcw /></button>
          <button aria-label={expanded ? "Küçült" : "Genişlet"} onClick={() => setExpanded(!expanded)}>
            {expanded ? <Minimize /> : <Maximize />}
          </button>
        </div>
      </div>
      <GameCanvas key={`${round}:${JSON.stringify(spec)}`} spec={spec} muted={muted} onGameOver={onGameOver} />
      <div className="game-meta">
        <h2><Gamepad2 size={24} /> {spec.title}</h2>
        <span>{templateNames[spec.templateId]} · {difficultyNames[spec.difficulty]}</span>
      </div>
      <p className="instructions">
        {spec.templateId === "custom" && <>
          <strong>Hedef</strong> {spec.goal}<br />
          <strong>Kontroller</strong> {spec.controls}
        </>}
        {spec.templateId === "runner" && <>Başlamak ve zıplamak için oyuna dokun veya oyun alanındayken <kbd>Boşluk</kbd> tuşuna bas.</>}
        {spec.templateId === "puzzle" && <>Kartlara dokunarak {templates.puzzle.slots.pairs[spec.difficulty]} çifti en az hamlede eşleştir.</>}
        {spec.templateId === "flight" && <>Her dokunuşta veya <kbd>Boşluk</kbd> tuşuna her basışta yüksel. Kayaların arasından geçerek puan topla.</>}
      </p>
    </section>
  );
}
