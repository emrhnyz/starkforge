"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, CornerDownLeft, LoaderCircle, Sparkles, Undo2, WandSparkles } from "lucide-react";
import { assets, demo, gameSchema, generatedSchema, type GameSpec } from "@/lib/game";
import { checkProgram } from "@/games/custom/worker-client";
import { repairSchema, type GameIssue, type GameRepair } from "@/games/custom/protocol";
import { mockGenerate } from "@/lib/mock-generate";
import { GamePreview } from "./GamePreview";

const examples = [
  { title: "Yıldız Geçidi", prompt: "Gece yıldızlar arasında uçuş", icon: assets.bee_a },
  { title: "Kozmik hafıza", prompt: "Uzayda kolay bir hafıza bulmacası", icon: assets.gem_blue },
  { title: "Orman koşusu", prompt: "Ormanda normal hızda koşu oyunu", icon: assets.hero_jump },
  { title: "Lav macerası", prompt: "Lav çölünde hızlı bir koşu oyunu", icon: assets.gem_red },
];

const ideas = [
  { title: "Gece yarışı", icon: assets.car_red, prompt: "Gece dört şeritli bir yolda mor arabamı süreyim. Farlarım yolu aydınlatsın. Şerit değiştirerek trafikteki araçlara çarpmadan ilerleyeyim." },
  { title: "Meteor yağmuru", icon: assets.ship, prompt: "Uzay gemimi parmağımla sürükleyeyim. Meteorlardan kaçarken 10 yıldız toplayayım. 3 canım olsun, her yıldızda biraz hızlansın." },
  { title: "Meyve avı", icon: assets.apple, prompt: "30 saniyede ekranda beliren meyvelere dokunup puan toplayayım. Donutlara dokunursam 2 puan kaybedeyim. Hedef 20 puan." },
];
const changes = [
  { title: "Can ekle", icon: assets.heart, prompt: "3 canım olsun. Hata yapınca bir can eksilsin ve 2 saniye dokunulmaz olayım." },
  { title: "Bonus ekle", icon: assets.gem_blue, prompt: "Ara sıra mavi bir elmas belirsin. Toplayınca 5 saniye boyunca puanım iki kat artsın." },
  { title: "Seviye ekle", icon: assets.star, prompt: "Oyun üç seviyeli olsun. Her seviyede biraz zorlaşsın ve seviye numarası görünsün." },
];
const saveKey = "starkforge.game.v1";
const issues: Record<GameIssue["reason"], string> = {
  syntax: "Oyun kuralları okunamadı.",
  drawing: "Bir görsel veya ses komutu geçersiz.",
  execution: "Oyun kuralları çalışırken hata oluştu.",
  empty: "İlk sahne boş kaldı.",
  earlyEnd: "Oyun başlar başlamaz sona erdi.",
  worker: "Oynatıcı yanıt vermedi. Sayfayı yenileyip tekrar dene.",
};

function save(game?: GameSpec) {
  try {
    if (game?.templateId === "custom") localStorage.setItem(saveKey, JSON.stringify(game));
    else localStorage.removeItem(saveKey);
    return true;
  } catch {
    return false;
  }
}

export function CreateStudio({ live }: { live: boolean }) {
  const [prompt, setPrompt] = useState("");
  const [edit, setEdit] = useState(false);
  const [history, setHistory] = useState<GameSpec[]>(live ? [] : [demo]);
  const [progress, setProgress] = useState("");
  const [model, setModel] = useState<"primary" | "fallback">("primary");
  const pending = Boolean(progress);
  const [error, setError] = useState<{ text: string; retry?: "fallback" | "local" } | null>(null);
  const [message, setMessage] = useState("");
  const preview = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const game = history.at(-1);
  const suggestions = live ? edit ? changes : ideas : examples;

  useEffect(() => {
    if (!live) return;
    let active = true;
    try {
      const saved = generatedSchema.safeParse(JSON.parse(localStorage.getItem(saveKey) ?? "null"));
      if (saved.success) {
        checkProgram(saved.data.program).then((issue) => {
          if (!active || issue) return;
          setHistory((items) => items.length ? items : [saved.data]);
          setMessage("Son oyunun bu tarayıcıdan açıldı.");
        }).catch(() => {});
      }
    } catch {
      // Storage is optional; private browsing must still support generation.
    }
    return () => { active = false; };
  }, [live]);

  function apply(next: GameSpec, source: string) {
    setHistory((items) => [...items.slice(-9), next]);
    const saved = live && next.templateId === "custom";
    setMessage(saved ? save(next) ? `${source} · Bu tarayıcıya kaydedildi` : "Oyun hazır, tarayıcıya kaydedilemedi." : `${source} · ${next.title}`);
    setError(null);
    setEdit(true);
    setPrompt("");
    if (window.matchMedia("(max-width: 900px)").matches) {
      requestAnimationFrame(() => preview.current?.scrollIntoView({ block: "nearest" }));
    }
  }

  async function generate(choice: "primary" | "fallback" | "local" = model) {
    if (!prompt.trim() || pending) return;
    setProgress(live ? edit ? "Oyun güncelleniyor…" : "Oyun kuralları yazılıyor…" : "Hazırlanıyor…");
    setError(null);
    setMessage("");
    try {
      let repair: GameRepair | undefined;
      for (let attempt = 0; attempt < 2; attempt++) {
        if (repair) setProgress("Gemini hatayı düzeltiyor…");
        const response = await fetch("/api/generate", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ prompt: prompt.trim(), previous: edit ? game : undefined, choice, repair }),
        });
        const result = await response.json();
        if (!response.ok) {
          if (!repair && response.status === 422 && result.repair) {
            repair = repairSchema.parse(result.repair);
            continue;
          }
          setError({ text: result.error ?? "Oyun oluşturulamadı.", retry: result.retry });
          return;
        }
        const source = result.mode === "gemini"
          ? result.model === "gemini-3.1-flash-lite" ? "Gemini 3.1 Flash-Lite" : "Gemini 4 Hydrogen"
          : "Yerel demo";
        const next = gameSchema.parse(result.game);
        if (next.templateId === "custom") {
          setProgress(repair ? "Düzeltme deneniyor…" : "Oyun deneniyor…");
          const issue = await checkProgram(next.program);
          if (issue) {
            if (!repair && result.mode === "gemini" && issue.reason !== "worker") {
              repair = { program: next.program, issue };
              continue;
            }
            setError({ text: `${issues[issue.reason]} ${repair ? "Otomatik düzeltme de denemeyi geçemedi. " : ""}Mevcut oyun değiştirilmedi.` });
            return;
          }
        }
        apply(next, repair ? "Otomatik düzeltildi" : source);
        return;
      }
    } catch {
      setError({ text: "Yanıt alınamadı. Mevcut oyunun korunuyor." });
    } finally {
      setProgress("");
    }
  }

  return (
    <main className="workspace">
      <div className="section-title">
        <h1>Oyun stüdyosu</h1>
        {live ? <select className="mode-badge" aria-label="Yapay zekâ modeli" value={model} disabled={pending}
          onChange={(event) => { setModel(event.target.value === "fallback" ? "fallback" : "primary"); setError(null); }}>
          <option value="primary">Gemini 4 Hydrogen</option>
          <option value="fallback">Gemini 3.1 Flash-Lite</option>
        </select> : <span className="mode-badge">Yerel demo · API yok</span>}
      </div>
      <div className="studio-grid">
        <section className="panel composer">
          <div className="modes">
            <button disabled={pending} aria-pressed={!edit} onClick={() => { setEdit(false); setError(null); if (edit) setPrompt(""); }}>Yeni oyun</button>
            <button disabled={pending || !game} aria-pressed={edit} onClick={() => { setEdit(true); setError(null); if (!edit) setPrompt(""); }}>Düzenle</button>
          </div>
          <form onSubmit={(event) => { event.preventDefault(); generate(); }}>
            <label htmlFor="idea">{edit ? "Neyi değiştirelim?" : "Nasıl bir oyun istiyorsun?"}</label>
            {live && <p className="hint">{edit ? `“${game?.title}” için istediğin değişikliği yaz.` : "Kimi yönetiyorsun? Nasıl hareket ediyorsun? Ne yapınca kazanıyorsun?"}</p>}
            <div className="input-box">
              <textarea ref={input} id="idea" value={prompt} maxLength={500} disabled={pending}
                placeholder={live ? edit ? "Örn. Bir can ekle ve ilk bölümü kolaylaştır." : "Örn. Küçük bir arıyı dokunarak uçurayım. Çiçekleri toplayıp kayalardan kaçayım."
                  : edit ? 'Örn. Daha hızlı olsun, adını “Yıldız” yap.' : "Koşu, uçuş veya hafıza… Örn. Uzayda kolay bir uçuş oyunu yap."}
                onChange={(e) => { setPrompt(e.target.value); setError(null); }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    generate();
                  }
                }}
              />
              <div className="counter">{prompt.length} / 500</div>
            </div>
            <button className="generate" type="submit" disabled={pending || !prompt.trim()}>
              {pending ? <LoaderCircle className="animate-spin" size={19} /> : <WandSparkles size={19} />}
              {progress || (edit ? "Değişiklikleri uygula" : "Oyun oluştur")}
              <CornerDownLeft size={16} />
            </button>
            {live && <p className="hint">Oyun testte hata verirse Gemini bir ek istekle düzeltmeyi dener.</p>}
          </form>
          {error && <p role="alert">{error.text}</p>}
          {error?.retry === "fallback" && (
            <button type="button" className="example" onClick={() => generate("fallback")}>
              <Sparkles size={16} /> Gemini 3.1 Flash-Lite ile dene
            </button>
          )}
          {error?.retry && (!live || (!edit && !game)) && (
            <button type="button" className="text-sm text-left text-[var(--accent)] hover:underline"
              onClick={() => generate("local")}>Yerel demoyla oluştur (API yok)</button>
          )}
          <div className="feedback" role="status">
            <span>{progress || message}</span>
            {history.length > 1 && (
              <button disabled={pending} onClick={() => {
                setHistory(history.slice(0, -1));
                if (live) save(history.at(-2));
                setMessage("Geri alındı");
                setError(null);
              }}><Undo2 size={15} /> Geri al</button>
            )}
          </div>
          <h2 className="eyebrow"><Sparkles size={15} /> {live ? edit ? "Değişiklik önerileri" : "Fikirlerden ilham al" : "Hazır fikirler"}</h2>
          {suggestions.map((ex) => (
            <button key={ex.title} className="example" disabled={pending} onClick={() => {
              if (live) {
                setPrompt(ex.prompt);
                setError(null);
                input.current?.focus();
                return;
              }
              const example = mockGenerate(ex.prompt);
              if (example) apply(example, "Örnek");
            }}>
              <Image src={ex.icon} alt="" width={36} height={36} unoptimized />
              {ex.title} <ArrowUpRight size={17} />
            </button>
          ))}
        </section>
        <div ref={preview} className="preview-wrap">
          {game ? <GamePreview spec={game} /> : (
            <section className="panel preview" aria-label="Önizleme">
              <div className="toolbar"><span className="eyebrow"><span className="live" /> Önizleme</span></div>
              <div className="empty-stage">
                <div className="orbit" aria-hidden="true">
                  <Image src={assets.meteor} alt="" width={40} height={40} unoptimized />
                  <Image src={assets.ship} alt="" width={92} height={76} unoptimized />
                  <Image src={assets.star} alt="" width={46} height={46} unoptimized />
                </div>
                <h2>{progress || "İlk oyununu tasarla"}</h2>
                <p>{pending ? "Hazır olduğunda burada oynayabilirsin." : "Fikrini birkaç cümleyle anlat. Oyna, sonra neyi değiştirmek istediğini yaz."}</p>
              </div>
              <p className="instructions">Tek oyunculu 2D oyunlar · Klavye ve dokunmatik kontrol</p>
            </section>
          )}
        </div>
      </div>
    </main>
  );
}
