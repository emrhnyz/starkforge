"use client";

import Link from "next/link";
import { use, useEffect, useState } from "react";
import { ArrowLeft, Heart, MessageCircle, Send } from "lucide-react";
import { gameSchema, type GameSpec } from "@/lib/game";
import { creatorName, saveCreatorName, visitorId } from "@/lib/visitor";
import { GamePreview } from "./GamePreview";

type Comment = { id: string; author: string; text: string; created: number };
type Entry = {
  id: string;
  creatorName: string;
  game: GameSpec;
  likes: number;
  likedBy: string[];
  comments: Comment[];
};

export function PlayView({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [entry, setEntry] = useState<Entry | null>(null);
  const [error, setError] = useState("");
  const [liked, setLiked] = useState(false);
  const [name, setName] = useState(() =>
    typeof window === "undefined" ? "Oyuncu" : creatorName("Oyuncu"),
  );
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    fetch(`/api/catalog/${id}`)
      .then(async (response) => {
        if (!response.ok) throw new Error("missing");
        return response.json();
      })
      .then((data) => {
        if (!active) return;
        const game = gameSchema.parse(data.game);
        const visitor = visitorId();
        setEntry({ ...data, game });
        setLiked(Array.isArray(data.likedBy) && data.likedBy.includes(visitor));
      })
      .catch(() => {
        if (active) setError("Bu oyun bulunamadı veya kaldırılmış.");
      });
    return () => {
      active = false;
    };
  }, [id]);

  async function toggleLike() {
    if (!entry || busy) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/catalog/${id}/social`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "like", visitorId: visitorId(), liked: !liked }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setLiked(data.liked);
      setEntry({ ...entry, likes: data.likes });
    } catch {
      setError("Beğeni kaydedilemedi.");
    } finally {
      setBusy(false);
    }
  }

  async function sendComment(event: React.FormEvent) {
    event.preventDefault();
    if (!entry || busy || comment.trim().length < 2) return;
    setBusy(true);
    try {
      const author = saveCreatorName(name) || "Oyuncu";
      const response = await fetch(`/api/catalog/${id}/social`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "comment",
          visitorId: visitorId(),
          author,
          text: comment.trim(),
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setEntry({ ...entry, comments: data.comments, likes: data.likes });
      setComment("");
      setError("");
    } catch {
      setError("Yorum gönderilemedi. Daha kısa veya farklı bir metin dene.");
    } finally {
      setBusy(false);
    }
  }

  if (error && !entry) {
    return (
      <main className="workspace">
        <p role="alert">{error}</p>
        <Link href="/explore">Keşfete dön</Link>
      </main>
    );
  }
  if (!entry) {
    return (
      <main className="workspace" role="status">
        Oyun açılıyor…
      </main>
    );
  }

  return (
    <main className="workspace play">
      <div className="project-bar">
        <Link href="/explore">
          <ArrowLeft size={17} /> Keşfet
        </Link>
        <h1>{entry.game.title}</h1>
        <span className="save-status">@{entry.creatorName}</span>
      </div>
      <div className="studio-grid play-grid">
        <div className="preview-wrap">
          <GamePreview spec={entry.game} />
        </div>
        <section className="panel social" aria-label="Beğeni ve yorumlar">
          <div className="social-actions">
            <button disabled={busy} aria-pressed={liked} onClick={toggleLike}>
              <Heart size={18} /> {liked ? "Beğenildi" : "Beğen"} · {entry.likes}
            </button>
            <span>
              <MessageCircle size={16} /> {entry.comments.length} yorum
            </span>
          </div>
          {error && <p role="alert">{error}</p>}
          <form className="comment-form" onSubmit={sendComment}>
            <input
              aria-label="Görünen adın"
              maxLength={32}
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Adın"
            />
            <textarea
              aria-label="Yorumun"
              maxLength={280}
              value={comment}
              onChange={(event) => setComment(event.target.value)}
              placeholder="Ne düşündün?"
            />
            <button className="generate" disabled={busy || comment.trim().length < 2} type="submit">
              <Send size={16} /> Gönder
            </button>
          </form>
          <div className="comment-list">
            {!entry.comments.length && <p className="hint">İlk yorumu sen yaz.</p>}
            {[...entry.comments].reverse().map((item) => (
              <article key={item.id}>
                <strong>{item.author}</strong>
                <time dateTime={new Date(item.created).toISOString()}>
                  {new Date(item.created).toLocaleString("tr-TR", {
                    month: "short",
                    day: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </time>
                <p>{item.text}</p>
              </article>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
