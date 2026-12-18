"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, GitCompareArrows, X } from "lucide-react";
import { checkProgram } from "@/games/custom/worker-client";
import { formatProgram } from "@/lib/format-program";
import { gameSchema, type GameSpec } from "@/lib/game";
import { compareRules, restoreRules, settingsChanges } from "@/lib/game-changes";
import type { Project, Revision } from "@/lib/projects";
import { validProgram } from "@/lib/validate-program";
import { GamePreview } from "./GamePreview";

async function changedLines(before: string, after: string) {
  const { structuredPatch } = await import("diff");
  const formatted = await Promise.all([formatProgram(before), formatProgram(after)]).catch(() => null);
  const [a, b] = formatted && formatted[0] !== formatted[1] ? formatted : [before, after];
  const patch = structuredPatch("game.js", "game.js", a, b, "", "", {
    context: 2,
    maxEditLength: 600,
    timeout: 100,
  });
  return patch?.hunks.flatMap((hunk) => [`@@ -${hunk.oldStart} +${hunk.newStart} @@`, ...hunk.lines]);
}

function CodeChanges({ before, after }: { before: string; after: string }) {
  const [lines, setLines] = useState<string[] | null>();
  useEffect(() => {
    let active = true;
    changedLines(before, after)
      .catch(() => null)
      .then((result) => {
        if (active) setLines(result ?? null);
      });
    return () => {
      active = false;
    };
  }, [before, after]);
  if (lines === undefined) return <p role="status">Kod karşılaştırılıyor…</p>;
  return (
    <pre className="review-code" tabIndex={0}>
      {lines ? (
        lines.map((line, index) => (
          <span key={index} data-sign={line[0]}>
            {line}
            {"\n"}
          </span>
        ))
      ) : (
        <>
          Kayıtlı sürüm{"\n"}
          {before}
          {"\n\n"}Öneri{"\n"}
          {after}
        </>
      )}
    </pre>
  );
}

function FieldChange({ label, before, after }: { label: string; before: string; after: string }) {
  return (
    <div className="field-change">
      <strong>{label}</strong>
      {before && <del>− {before}</del>}
      {after && <ins>+ {after}</ins>}
    </div>
  );
}

type Props = {
  project: Project;
  proposal: Revision;
  onAccept: (game: GameSpec, adjusted: boolean) => void;
  onDiscard: () => void;
};

export function EditReview({ project, proposal, onAccept, onDiscard }: Props) {
  const original = project.revisions[project.cursor].game;
  const [candidate, setCandidate] = useState(proposal.game);
  const [showOriginal, setShowOriginal] = useState(false);
  const [showCode, setShowCode] = useState(false);
  const [restored, setRestored] = useState(new Set<string>());
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");
  const preview = useRef<HTMLDivElement>(null);
  const before = original.templateId === "custom" ? original.program : "";
  const proposed = proposal.game.templateId === "custom" ? proposal.game.program : "";
  const after = candidate.templateId === "custom" ? candidate.program : "";
  const { rules, controls } = useMemo(() => compareRules(before, proposed), [before, proposed]);
  const fields = settingsChanges(original, candidate);
  const identical = !fields.length && before === after;
  const branching = project.cursor < project.revisions.length - 1;

  useEffect(() => {
    if (window.matchMedia("(max-width: 900px)").matches) {
      preview.current?.scrollIntoView({ block: "start" });
    }
  }, []);

  async function toggleRule(key: string) {
    const selected = new Set(restored);
    if (selected.has(key)) selected.delete(key);
    else selected.add(key);
    setChecking(true);
    setError("");
    try {
      const program = restoreRules(proposed, rules, selected);
      const next = gameSchema.parse({ ...proposal.game, program });
      if (!validProgram(program) || (await checkProgram(program))) {
        setError("Bu değerle oyun çalışmadı. Son çalışan öneri korunuyor.");
        return;
      }
      setCandidate(next);
      setRestored(selected);
      setShowOriginal(false);
    } catch {
      setError("Değişiklik sınanamadı. Son çalışan öneri korunuyor.");
    } finally {
      setChecking(false);
    }
  }

  return (
    <>
      <section className="panel conversation review" aria-label="Değişiklik incelemesi">
        <h2 className="chat-heading">
          <GitCompareArrows size={18} /> Neler değişti?
        </h2>
        <div className="review-body">
          <p className="bubble">{proposal.prompt}</p>
          <p className="review-note">
            {proposal.source} · Öneriyi oyna ve kontrol et. Onaylayana kadar kaydedilmez.
          </p>
          {rules.map(({ key, label, value, previous }) => (
            <div className="rule-change" key={key}>
              <div>
                <strong>{label}</strong>
                <span>
                  {previous ?? "Yeni"} → {restored.has(key) ? `${previous} (korundu)` : value}
                </span>
              </div>
              {previous !== undefined && (
                <button disabled={checking} aria-pressed={restored.has(key)} onClick={() => toggleRule(key)}>
                  {restored.has(key) ? `Öneriyi kullan (${value})` : `Eski değeri koru (${previous})`}
                </button>
              )}
            </div>
          ))}
          {controls && <FieldChange label="Kodda kullanılan kontroller" {...controls} />}
          {fields.map((field) => (
            <FieldChange key={field.label} {...field} />
          ))}
          {before !== after && (
            <>
              <p className="review-note">Oyun kodu değişti. Özet yalnızca tanınan kuralları gösterir.</p>
              <details onToggle={(event) => setShowCode(event.currentTarget.open)}>
                <summary>game.js · Kod farkları</summary>
                {showCode && <CodeChanges key={after} before={before} after={after} />}
              </details>
            </>
          )}
        </div>
        <div className="review-footer">
          {checking && <p role="status">Oyun deneniyor…</p>}
          {error && <p role="alert">{error}</p>}
          {identical && <p role="status">Kayıtlı sürümle aynı. Yeni sürüm gerekmez.</p>}
          {branching && <p>Onaylarsan bu sürümden sonraki kayıtların yerini öneri alacak.</p>}
          <div>
            <button onClick={onDiscard}>
              <X size={16} /> Vazgeç
            </button>
            <button
              className="generate"
              disabled={checking || identical}
              onClick={() => onAccept(candidate, restored.size > 0)}
            >
              <Check size={16} /> Öneriyi kabul et
            </button>
          </div>
        </div>
      </section>
      <div className="preview-wrap review-preview" ref={preview}>
        <div className="modes" aria-label="Oynanacak sürüm" role="group">
          <button aria-pressed={showOriginal} onClick={() => setShowOriginal(true)}>
            Sürüm {project.cursor + 1}
          </button>
          <button aria-pressed={!showOriginal} onClick={() => setShowOriginal(false)}>
            Yeni öneri
          </button>
        </div>
        <GamePreview spec={showOriginal ? original : candidate} />
      </div>
    </>
  );
}
