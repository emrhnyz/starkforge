"use client";

import Image from "next/image";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowUp,
  ArrowUpRight,
  Check,
  CodeXml,
  FolderOpen,
  Gamepad2,
  LoaderCircle,
  MessageSquareText,
  Plus,
  Redo2,
  Share2,
  Sparkles,
  Undo2,
  WandSparkles,
} from "lucide-react";
import { assets, demo, gameSchema, type GameSpec } from "@/lib/game";
import { loadProjects, revise, saveProject, type Project, type Revision } from "@/lib/projects";
import { creatorName, saveCreatorName } from "@/lib/visitor";
import { publishGameCall, txUrl } from "@/lib/chain/registry";
import { recordPublication } from "@/lib/chain/client";
import { useWallet } from "./wallet/WalletProvider";
import { EditReview } from "./EditReview";
import { GameFiles } from "./GameFiles";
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
  {
    title: "Gece yarışı",
    icon: assets.car_red,
    prompt:
      "Gece dört şeritli bir yolda mor arabamı süreyim. Farlarım yolu aydınlatsın. Şerit değiştirerek trafikteki araçlara çarpmadan ilerleyeyim.",
  },
  {
    title: "Meteor yağmuru",
    icon: assets.ship,
    prompt:
      "Uzay gemimi parmağımla sürükleyeyim. Meteorlardan kaçarken 10 yıldız toplayayım. 3 canım olsun, her yıldızda biraz hızlansın.",
  },
  {
    title: "Mantar zıpla",
    icon: assets.hero_jump,
    prompt:
      "Ormanda platformdan platforma zıplayayım. Altın paraları toplayayım, kırmızı mantarlardan kaçayım. 3 canım olsun.",
  },
  {
    title: "Mücevher eşle",
    icon: assets.gem_blue,
    prompt:
      "4x3 kart ızgarasında aynı mücevherleri eşleyeyim. En az hamlede tüm çiftleri bulayım.",
  },
  {
    title: "Meyve avı",
    icon: assets.apple,
    prompt:
      "30 saniyede ekranda beliren meyvelere dokunup puan toplayayım. Donutlara dokunursam 2 puan kaybedeyim. Hedef 20 puan.",
  },
];
const changes = [
  {
    title: "Can ekle",
    icon: assets.heart,
    prompt: "3 canım olsun. Hata yapınca bir can eksilsin ve 2 saniye dokunulmaz olayım.",
  },
  {
    title: "Bonus ekle",
    icon: assets.gem_blue,
    prompt: "Ara sıra mavi bir elmas belirsin. Toplayınca 5 saniye boyunca puanım iki kat artsın.",
  },
  {
    title: "Seviye ekle",
    icon: assets.star,
    prompt: "Oyun üç seviyeli olsun. Her seviyede biraz zorlaşsın ve seviye numarası görünsün.",
  },
];
const issues: Record<GameIssue["reason"], string> = {
  syntax: "Oyun kuralları okunamadı.",
  drawing: "Bir görsel veya ses komutu geçersiz.",
  execution: "Oyun kuralları çalışırken hata oluştu.",
  empty: "İlk sahne boş kaldı.",
  earlyEnd: "Oyun başlar başlamaz sona erdi.",
  stuck: "Kontroller veya hareket denemede yanıt vermedi.",
  worker: "Oynatıcı yanıt vermedi. Sayfayı yenileyip tekrar dene.",
};

function iconFor(game: GameSpec) {
  if (game.templateId === "puzzle") return assets.gem_blue;
  if (game.templateId === "flight") return assets.bee_a;
  if (game.templateId === "custom") {
    if (/road\(|car_/.test(game.program)) return assets.car_red;
    if (/\bcard\s*\(|gem_/.test(game.program)) return assets.gem_blue;
    if (/platformer\s*\(|hero_/.test(game.program)) return assets.hero_jump;
    if (/apple|donut|pizza|banana/.test(game.program)) return assets.apple;
    if (/ship|meteor/.test(game.program)) return assets.ship;
  }
  return assets.hero_jump;
}

type ChainState = {
  id: string;
  contentHash: string;
  status: "offer" | "pending" | "done" | "failed";
  txHash?: string;
  error?: string;
};

export function CreateStudio({ live }: { live: boolean }) {
  const [prompt, setPrompt] = useState("");
  const [projects, setProjects] = useState<Project[]>([]);
  const activeId = useSearchParams().get("project");
  const [files, setFiles] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [unsaved, setUnsaved] = useState<string[]>([]);
  const [warning, setWarning] = useState("");
  const [progress, setProgress] = useState("");
  const [ready, setReady] = useState(false);
  const [selectedModel, setModel] = useState<Project["model"] | null>(null);
  const [proposal, setProposal] = useState<{
    base: Project;
    revision: Revision;
    model: Project["model"];
  } | null>(null);
  const pending = Boolean(progress);
  const [error, setError] = useState<{ text: string; retry?: "fallback" | "local" } | null>(null);
  const [publishedUrl, setPublishedUrl] = useState("");
  const [chain, setChain] = useState<ChainState | null>(null);
  const wallet = useWallet();
  const preview = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const request = useRef<AbortController | null>(null);
  const project = projects.find((item) => item.id === activeId);
  const model = selectedModel ?? project?.model ?? "primary";
  const game = project?.revisions[project.cursor].game;
  const suggestions = live ? (project ? changes : ideas) : project ? [] : examples;

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      try {
        const saved = loadProjects(localStorage);
        setProjects(saved.projects);
        if (saved.invalid) setWarning("Bazı kayıtlar okunamadı. Diğer projelerin korunuyor.");
      } catch {
        setWarning("Tarayıcı depolaması kapalı. Projeler yalnızca bu sekmede kalır.");
      }
      setReady(true);
    });
    return () => {
      active = false;
    };
  }, []);

  // The URL is authoritative for header links as well as browser Back/Forward.
  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      setModel(null);
      setProposal(null);
      setFiles(false);
      setDirty(false);
      setProgress("");
      setPrompt("");
      setError(null);
      setPublishedUrl("");
      setChain(null);
    });
    return () => {
      active = false;
      request.current?.abort();
    };
  }, [activeId]);

  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [project, progress, error, proposal]);

  function navigate(to?: Project) {
    if (dirty && !window.confirm("Dosyalardaki uygulanmamış değişiklikler silinsin mi?")) return;
    if (proposal && !window.confirm("Kaydedilmemiş öneriden vazgeçilsin mi?")) return;
    window.history.pushState(null, "", to ? `/create?project=${to.id}` : "/create");
    window.scrollTo(0, 0);
  }

  function persist(next: Project) {
    setProjects((items) => [next, ...items.filter((item) => item.id !== next.id)]);
    try {
      saveProject(localStorage, next);
      setUnsaved((ids) => ids.filter((id) => id !== next.id));
    } catch {
      setUnsaved((ids) => [...new Set([...ids, next.id])]);
    }
  }

  function apply(next: GameSpec, source: string, text: string, usedModel = model) {
    const updated = revise(project, { game: next, source, prompt: text }, usedModel);
    persist(updated);
    if (!project) navigate(updated);
    setProposal(null);
    setModel(null);
    setDirty(false);
    setFiles(false);
    setError(null);
    setPrompt("");
    if (window.matchMedia("(max-width: 900px)").matches) {
      requestAnimationFrame(() => preview.current?.scrollIntoView({ block: "nearest" }));
    }
  }

  function moveVersion(offset: number) {
    if (!project || !project.revisions[project.cursor + offset]) return;
    persist({ ...project, cursor: project.cursor + offset, updated: Date.now() });
    setError(null);
    setPublishedUrl("");
    setChain(null);
  }

  async function publish() {
    if (!project || !game || pending || files || proposal) return;
    const name = window.prompt("Yayında görünecek adın", creatorName("Oyuncu"))?.trim();
    if (!name || name.length < 2) return;
    saveCreatorName(name);
    setProgress("Yayınlanıyor…");
    setError(null);
    try {
      const response = await fetch("/api/catalog", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ game, creatorName: name, projectId: project.id }),
      });
      const result = await response.json();
      if (!response.ok) {
        setError({ text: result.error ?? "Yayınlanamadı." });
        return;
      }
      setPublishedUrl(result.url);
      if (wallet.status === "connected") void registerOnchain(result.id, result.contentHash);
      else setChain({ id: result.id, contentHash: result.contentHash, status: "offer" });
    } catch {
      setError({ text: "Yayınlanamadı. Bağlantını kontrol et." });
    } finally {
      setProgress("");
    }
  }

  /** Publishes the game on the GameRegistry contract, then has the server verify the transaction. */
  async function registerOnchain(id: string, contentHash: string, sentTx?: string) {
    let txHash = sentTx;
    setChain({ id, contentHash, status: "pending", txHash });
    try {
      if (!txHash) {
        if (wallet.status !== "connected" && !(await wallet.connect())) throw new Error("Giriş yapılmadı.");
        txHash = await wallet.execute([publishGameCall(id, contentHash)]);
        setChain({ id, contentHash, status: "pending", txHash });
      }
      const onchain = await recordPublication(id, txHash);
      setChain({ id, contentHash, status: "done", txHash: onchain.txHash });
    } catch (reason) {
      const text = reason instanceof Error && reason.message ? reason.message : "Starknet kaydı yapılamadı.";
      setChain({ id, contentHash, status: "failed", txHash, error: text });
    }
  }

  async function generate(choice: "primary" | "fallback" | "local" = model) {
    if (!prompt.trim() || pending || files || proposal) return;
    const controller = new AbortController();
    request.current = controller;
    setProgress(live ? (project ? "Oyun güncelleniyor…" : "Oyun kuralları yazılıyor…") : "Hazırlanıyor…");
    setError(null);
    try {
      let repair: GameRepair | undefined;
      for (let attempt = 0; attempt < 2; attempt++) {
        if (repair) setProgress("Gemini hatayı düzeltiyor…");
        const response = await fetch("/api/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({ prompt: prompt.trim(), previous: game, choice, repair }),
        });
        const result = await response.json();
        if (controller.signal.aborted) return;
        if (!response.ok) {
          if (!repair && response.status === 422 && result.repair) {
            repair = repairSchema.parse(result.repair);
            continue;
          }
          setError({ text: result.error ?? "Oyun oluşturulamadı.", retry: result.retry });
          return;
        }
        const source =
          result.mode === "gemini"
            ? result.model === "gemini-3.1-flash-lite"
              ? "Gemini 3.1 Flash-Lite"
              : "Gemini 4 Hydrogen"
            : "Yerel demo";
        const next = gameSchema.parse(result.game);
        if (next.templateId === "custom") {
          setProgress(repair ? "Düzeltme deneniyor…" : "Oyun deneniyor…");
          const issue = await checkProgram(next.program);
          if (controller.signal.aborted) return;
          if (issue) {
            if (!repair && result.mode === "gemini" && issue.reason !== "worker") {
              repair = { program: next.program, issue };
              continue;
            }
            setError({
              text: `${issues[issue.reason]} ${repair ? "Otomatik düzeltme de denemeyi geçemedi. " : ""}Mevcut oyun değiştirilmedi.`,
            });
            return;
          }
        }
        const revision = {
          game: next,
          source: repair ? "Otomatik düzeltildi" : source,
          prompt: prompt.trim(),
        };
        const usedModel = choice === "local" ? model : choice;
        if (project) setProposal({ base: project, revision, model: usedModel });
        else apply(next, revision.source, revision.prompt, usedModel);
        return;
      }
    } catch {
      if (!controller.signal.aborted) setError({ text: "Yanıt alınamadı. Mevcut oyunun korunuyor." });
    } finally {
      if (!controller.signal.aborted) setProgress("");
    }
  }

  const modelPicker = live ? (
    <select
      aria-label="Yapay zekâ modeli"
      value={model}
      disabled={!ready || pending || files}
      onChange={(event) => {
        setModel(event.target.value === "fallback" ? "fallback" : "primary");
        setError(null);
      }}
    >
      <option value="primary">Gemini 4 Hydrogen</option>
      <option value="fallback">Gemini 3.1 Flash-Lite</option>
    </select>
  ) : (
    <span className="hint">Yerel demo · API yok</span>
  );
  const composer = (
    <form
      className="prompt-form"
      onSubmit={(event) => {
        event.preventDefault();
        generate();
      }}
    >
      <textarea
        ref={input}
        id="idea"
        value={prompt}
        maxLength={500}
        disabled={!ready || pending || files}
        aria-label={project ? "Neyi değiştirelim?" : "Oyun fikrin"}
        placeholder={
          files
            ? "Sohbete dönmek için dosyaları kapat."
            : project
              ? live
                ? "Oyunda neyi değiştirelim?"
                : "Örn. Daha zor olsun."
              : live
                ? "Oyununu tarif et… Örneğin, uzay gemimle yıldızları toplayayım."
                : "Örn. Uzayda kolay bir hafıza oyunu yap."
        }
        onChange={(e) => {
          setPrompt(e.target.value);
          setError(null);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            generate();
          }
        }}
      />
      <div className="prompt-tools">
        {modelPicker}
        <span className="counter">{prompt.length}/500</span>
        <button
          className="generate"
          type="submit"
          disabled={pending || files || !prompt.trim()}
          aria-label={project ? "Değişiklik önerisi iste" : "Oyun oluştur"}
        >
          {!project && <span>{pending ? "Hazırlanıyor" : "Oyun oluştur"}</span>}
          {pending ? <LoaderCircle className="animate-spin" size={18} /> : <ArrowUp size={19} />}
        </button>
      </div>
    </form>
  );
  const notice = (
    <div className="studio-notice">
      {pending && (
        <p className="progress" role="status">
          <Sparkles size={16} />
          {progress}
        </p>
      )}
      {error && <p role="alert">{error.text}</p>}
      {error?.retry === "fallback" && (
        <button type="button" className="example" onClick={() => generate("fallback")}>
          <Sparkles size={16} /> Gemini 3.1 Flash-Lite ile dene
        </button>
      )}
      {error?.retry && (!live || !project) && (
        <button
          type="button"
          className="text-sm text-left text-[var(--accent)] hover:underline"
          onClick={() => generate("local")}
        >
          Yerel demoyla oluştur (API yok)
        </button>
      )}
    </div>
  );
  const chips = suggestions.length > 0 && (
    <div className="idea-chips">
      {suggestions.map((ex) => (
        <button
          key={ex.title}
          disabled={!ready || pending || files}
          onClick={() => {
            if (live) {
              setPrompt(ex.prompt);
              setError(null);
              input.current?.focus();
              return;
            }
            const example = mockGenerate(ex.prompt);
            if (example) apply(example, "Yerel demo", ex.prompt);
          }}
        >
          <Image src={ex.icon} alt="" width={21} height={21} unoptimized />
          {ex.title}
        </button>
      ))}
    </div>
  );

  if (!ready && activeId)
    return (
      <main className="workspace" role="status">
        Proje açılıyor…
      </main>
    );
  if (!project || !game)
    return (
      <main className="workspace launch">
        <section className="launch-hero">
          <span className="eyebrow">
            <WandSparkles size={16} /> Oyun stüdyosu
          </span>
          <h1>
            Nasıl bir oyun <em>yapalım?</em>
          </h1>
          <p>Fikrini yaz, oyna ve sohbet ederek geliştir.</p>
          <div className="launch-composer">
            {composer}
            {notice}
            {chips}
          </div>
        </section>
        <section className="library" aria-label="Projelerim">
          <div className="library-title">
            <h2>
              <FolderOpen size={21} /> Projelerim
            </h2>
            <span>Bu tarayıcıda</span>
          </div>
          {activeId && <p role="alert">Bu proje bu tarayıcıda bulunamadı.</p>}
          {warning && <p role="alert">{warning}</p>}
          <div className="project-list">
            {projects.map((item) => {
              const spec = item.revisions[item.cursor].game;
              return (
                <button
                  className="project-card"
                  key={item.id}
                  disabled={pending}
                  onClick={() => navigate(item)}
                >
                  <span className={`cover cover-${spec.theme}`}>
                    <Image src={iconFor(spec)} alt="" width={46} height={46} unoptimized />
                  </span>
                  <span>
                    <strong>{spec.title}</strong>
                    <small>
                      {unsaved.includes(item.id)
                        ? "Kaydedilemedi"
                        : new Date(item.updated).toLocaleString("tr-TR", {
                            month: "short",
                            day: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}{" "}
                      · Sürüm {item.cursor + 1}
                    </small>
                  </span>
                  <ArrowUpRight size={18} />
                </button>
              );
            })}
            {!projects.length && (
              <div className="empty-library">
                <Gamepad2 size={28} />
                <div>
                  <strong>İlk oyununu oluştur</strong>
                  <p>Oyunların ve sohbetlerin burada otomatik kaydedilir.</p>
                </div>
              </div>
            )}
          </div>
        </section>
        {live ? (
          <p className="hint launch-note">
            Gemini, oyun testinde hata çıkarsa bir ek istekle düzeltmeyi dener.
          </p>
        ) : (
          <div className="demo-preview">
            <GamePreview spec={demo} />
          </div>
        )}
      </main>
    );

  const failedSave = unsaved.includes(project.id);
  const closeFiles = () => {
    if (dirty && !window.confirm("Uygulanmamış değişiklikler silinsin mi?")) return;
    setDirty(false);
    setFiles(false);
  };
  return (
    <main className="workspace editor">
      <div className="project-bar">
        <button disabled={pending} onClick={() => navigate()}>
          <ArrowLeft size={17} />
          Projelerim
        </button>
        <h1 aria-label="Oyun stüdyosu">{game.title}</h1>
        <span className="save-status">
          {failedSave ? (
            "Kaydedilemedi"
          ) : proposal ? (
            "Onay bekliyor"
          ) : (
            <>
              <Check size={15} />
              Bu tarayıcıda kayıtlı
            </>
          )}
        </span>
        <button
          disabled={pending || files || Boolean(proposal)}
          onClick={publish}
          title="Bu sürümü sitede yayınla"
        >
          <Share2 size={17} />
          Yayınla
        </button>
        <button
          disabled={pending}
          onClick={() => {
            navigate();
            requestAnimationFrame(() => input.current?.focus());
          }}
        >
          <Plus size={17} />
          Yeni oyun
        </button>
      </div>
      {failedSave && (
        <p role="alert">
          Kayıt alanı dolu veya kapalı. Sayfayı yenilersen değişiklikler kaybolabilir.{" "}
          <button onClick={() => persist(project)}>Tekrar kaydet</button>
        </p>
      )}
      {publishedUrl && (
        <p className="publish-note" role="status">
          Yayınlandı. Taslak üzerindeki sonraki değişiklikler bu yayını değiştirmez.{" "}
          <a href={publishedUrl}>Herkese açık sayfayı aç</a>
        </p>
      )}
      {chain && (
        <p className="publish-note chain-note" role="status">
          {chain.status === "offer" && (
            <>
              Starknet&apos;e kaydedersen oyunun yaratıcısı olarak sen görünürsün ve skorlar zincire yazılabilir.{" "}
              <button
                onPointerEnter={wallet.prepare}
                onFocus={wallet.prepare}
                onClick={() => void registerOnchain(chain.id, chain.contentHash)}
              >
                Starknet&apos;e kaydet
              </button>
            </>
          )}
          {chain.status === "pending" && (
            <>
              Starknet&apos;e kaydediliyor…{" "}
              {chain.txHash && (
                <a href={txUrl(chain.txHash)} target="_blank" rel="noreferrer">
                  İşlemi gör
                </a>
              )}
            </>
          )}
          {chain.status === "done" && chain.txHash && (
            <>
              Starknet Sepolia&apos;ya kaydedildi.{" "}
              <a href={txUrl(chain.txHash)} target="_blank" rel="noreferrer">
                İşlemi gör
              </a>
            </>
          )}
          {chain.status === "failed" && (
            <>
              {chain.error}{" "}
              <button onClick={() => void registerOnchain(chain.id, chain.contentHash, chain.txHash)}>
                Tekrar dene
              </button>
            </>
          )}
        </p>
      )}
      <div className="studio-grid">
        {proposal?.base === project ? (
          <EditReview
            project={project}
            proposal={proposal.revision}
            onDiscard={() => {
              setProposal(null);
              requestAnimationFrame(() => input.current?.focus());
            }}
            onAccept={(next, adjusted) => {
              const { source, prompt } = proposal.revision;
              apply(next, adjusted ? `${source} · Düzenlendi` : source, prompt, proposal.model);
            }}
          />
        ) : (
          <>
            <section className="panel conversation" aria-label="Oyun sohbeti">
              <div className="chat-heading">
                <MessageSquareText size={18} /> Sohbet
                <button
                  aria-label="Geri al"
                  title="Geri al"
                  disabled={files || pending || !project.cursor}
                  onClick={() => moveVersion(-1)}
                >
                  <Undo2 size={17} />
                </button>
                <button
                  aria-label="Yinele"
                  title="Yinele"
                  disabled={files || pending || project.cursor === project.revisions.length - 1}
                  onClick={() => moveVersion(1)}
                >
                  <Redo2 size={17} />
                </button>
              </div>
              <div key={project.id} className="chat-log" ref={log} role="log">
                {project.revisions.slice(0, project.cursor + 1).map((revision, index) => (
                  <div className="exchange" key={index}>
                    {revision.prompt && <p className="bubble">{revision.prompt}</p>}
                    <div className="reply">
                      <div>
                        <Sparkles size={15} />
                        {revision.source}
                      </div>
                      <p>
                        {revision.game.templateId === "custom"
                          ? revision.game.goal
                          : `${revision.game.title} hazır.`}
                      </p>
                      <button
                        disabled={files || pending || index === project.cursor}
                        onClick={() => moveVersion(index - project.cursor)}
                      >
                        {index === project.cursor ? <Check size={14} /> : <Undo2 size={14} />}Sürüm{" "}
                        {index + 1}
                        {index !== project.cursor && " · Geri dön"}
                      </button>
                    </div>
                  </div>
                ))}
                {pending && <p className="bubble">{prompt}</p>}
                {notice}
              </div>
              {chips}
              {composer}
            </section>
            <div ref={preview} className="preview-wrap">
              {files ? (
                <GameFiles
                  key={project.id}
                  game={game}
                  onDirty={setDirty}
                  onClose={closeFiles}
                  onApply={(next, names) => apply(next, "Elle düzenlendi", names)}
                />
              ) : (
                <GamePreview
                  spec={game}
                  tools={
                    <button
                      title="Oyun dosyaları"
                      aria-label="Dosyalar"
                      disabled={pending}
                      className="code-button"
                      onClick={() => setFiles(true)}
                    >
                      <CodeXml />
                      Dosyalar
                    </button>
                  }
                />
              )}
            </div>
          </>
        )}
      </div>
    </main>
  );
}
