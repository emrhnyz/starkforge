"use client";

import { useState } from "react";
import { Braces, FileCode2, Play, WrapText } from "lucide-react";
import { gameSchema, type GameSpec } from "@/lib/game";
import { formatProgram } from "@/lib/format-program";
import { moderatePrompt } from "@/lib/moderation";
import { checkProgram } from "@/games/custom/worker-client";

type Props = {
  game: GameSpec;
  onApply: (game: GameSpec, files: string) => void;
  onClose: () => void;
  onDirty: (dirty: boolean) => void;
};

export function GameFiles({ game, onApply, onClose, onDirty }: Props) {
  const custom = game.templateId === "custom";
  const originalCode = custom ? game.program : "";
  const originalConfig = JSON.stringify(game, (key, value) => (key === "program" ? undefined : value), 2);
  const [code, setCode] = useState(originalCode);
  const [config, setConfig] = useState(originalConfig);
  const [showCode, setShowCode] = useState(custom);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const changed = [
    code !== originalCode ? "game.js" : "",
    config !== originalConfig ? "game.json" : "",
  ].filter(Boolean);
  const file = showCode ? "game.js" : "game.json";

  function update(value: string) {
    if (showCode) setCode(value);
    else setConfig(value);
    onDirty(
      showCode
        ? value !== originalCode || config !== originalConfig
        : value !== originalConfig || code !== originalCode,
    );
    setError("");
  }

  async function format() {
    setBusy(true);
    try {
      if (!showCode) return update(JSON.stringify(JSON.parse(config), null, 2));
      update(await formatProgram(code));
    } catch {
      setError(`${file} biçimlendirilemedi. Yazımını kontrol et.`);
    } finally {
      setBusy(false);
    }
  }

  async function apply() {
    setError("");
    setBusy(true);
    try {
      const metadata = JSON.parse(config);
      const parsed = gameSchema.safeParse(custom ? { ...metadata, program: code } : metadata);
      if (!parsed.success) {
        const field = parsed.error.issues[0].path.join(".") || "game.json";
        return setError(`Geçersiz alan: ${field}. Alan adlarını ve değerlerini kontrol et.`);
      }
      const next = parsed.data;
      if (next.templateId !== game.templateId || !moderatePrompt(next.title, false).ok) {
        return setError("Oyun türünü koru ve özgün bir başlık kullan.");
      }
      if (next.templateId === "custom") {
        const { validProgram } = await import("@/lib/validate-program");
        if (!validProgram(next.program))
          return setError("game.js içinde yazım hatası veya desteklenmeyen bir komut var.");
        const issue = await checkProgram(next.program);
        if (issue)
          return setError(
            `Oyun çalışmadı (${issue.frame}. kare${issue.field ? ` · ${issue.field}` : ""}). Önceki sürüm korunuyor.`,
          );
      }
      onApply(next, changed.join(", "));
    } catch (reason) {
      setError(
        reason instanceof SyntaxError
          ? "game.json geçerli bir JSON değil."
          : "Oyun sınanamadı. Önceki sürüm korunuyor.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel files" aria-label="Oyun dosyaları">
      <div className="file-tabs">
        {custom && (
          <button disabled={busy} aria-pressed={showCode} onClick={() => setShowCode(true)}>
            <FileCode2 size={16} />
            game.js
          </button>
        )}
        <button disabled={busy} aria-pressed={!showCode} onClick={() => setShowCode(false)}>
          <Braces size={16} />
          game.json
        </button>
        <button disabled={busy} onClick={format} title="Biçimlendir" aria-label="Biçimlendir">
          <WrapText size={17} />
        </button>
      </div>
      <p className="hint">
        {showCode
          ? "Her karede çalışan update(i, dt) gövdesi. Durumu s içinde sakla."
          : "Oyunun başlığını, temasını ve açıklamalarını düzenle. templateId sabit kalmalı."}
      </p>
      <textarea
        aria-label={`${file} içeriği`}
        spellCheck={false}
        autoCapitalize="off"
        disabled={busy}
        value={showCode ? code : config}
        onChange={(event) => update(event.target.value)}
      />
      {error && <p role="alert">{error}</p>}
      <div className="file-actions">
        <button disabled={busy} onClick={onClose}>
          Önizlemeye dön
        </button>
        <button className="generate" disabled={busy || !changed.length} onClick={apply}>
          <Play size={15} /> {busy ? "İşleniyor…" : "Uygula ve oyna"}
        </button>
      </div>
    </section>
  );
}
