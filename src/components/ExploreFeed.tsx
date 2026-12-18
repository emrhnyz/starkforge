"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Heart, MessageCircle, Sparkles, WandSparkles } from "lucide-react";
import { assets, themes, type GameSpec } from "@/lib/game";

type Card = {
  id: string;
  created: number;
  updated: number;
  creatorName: string;
  title: string;
  theme: GameSpec["theme"];
  templateId: GameSpec["templateId"];
  goal: string;
  likes: number;
  comments: number;
};

function coverIcon(card: Card) {
  if (card.templateId === "puzzle") return assets.gem_blue;
  if (card.templateId === "flight") return assets.bee_a;
  if (card.templateId === "runner") return assets.hero_jump;
  if (/mücevher|eşle|kart/i.test(card.title + card.goal)) return assets.gem_blue;
  if (/mantar|platform|zıpla|orman/i.test(card.title + card.goal)) return assets.hero_jump;
  if (/meyve|donut|elma/i.test(card.title + card.goal)) return assets.apple;
  if (/yıldız|meteor|uzay/i.test(card.title + card.goal)) return assets.ship;
  if (/araba|sür|gece|yol/i.test(card.title + card.goal)) return assets.car_red;
  return assets.star;
}

export function ExploreFeed() {
  const [games, setGames] = useState<Card[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    fetch("/api/catalog")
      .then(async (response) => {
        if (!response.ok) throw new Error("load");
        return response.json();
      })
      .then((data) => {
        if (active) setGames(data.games ?? []);
      })
      .catch(() => {
        if (active) setError("Keşfet akışı yüklenemedi. Biraz sonra tekrar dene.");
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="workspace explore">
      <section className="explore-hero">
        <span className="eyebrow">
          <Sparkles size={16} /> Keşfet
        </span>
        <h1>
          Topluluğun <em>oyunları</em>
        </h1>
        <p>Beğen, yorumla, oyna. Beğendiğin fikri stüdyoda sen de üret.</p>
        <Link className="generate explore-cta" href="/create">
          <WandSparkles size={18} /> Kendi oyununu yap
        </Link>
      </section>
      {error && <p role="alert">{error}</p>}
      {!games && !error && (
        <p className="hint" role="status">
          Oyunlar yükleniyor…
        </p>
      )}
      <div className="feed-list">
        {games?.map((card) => (
          <article key={card.id} className={`feed-card cover-${card.theme}`}>
            <Link href={`/play/${card.id}`} className="feed-cover">
              <Image src={coverIcon(card)} alt="" width={72} height={72} unoptimized />
            </Link>
            <div className="feed-body">
              <div className="feed-meta">
                <strong>{card.creatorName}</strong>
                <span>{themes[card.theme].name}</span>
              </div>
              <h2>
                <Link href={`/play/${card.id}`}>{card.title}</Link>
              </h2>
              <p>{card.goal}</p>
              <div className="feed-actions">
                <span>
                  <Heart size={15} /> {card.likes}
                </span>
                <span>
                  <MessageCircle size={15} /> {card.comments}
                </span>
                <Link href={`/play/${card.id}`}>Oyna</Link>
              </div>
            </div>
          </article>
        ))}
      </div>
    </main>
  );
}
