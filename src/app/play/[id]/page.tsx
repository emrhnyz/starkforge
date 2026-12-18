import { Suspense } from "react";
import { AppHeader } from "@/components/AppHeader";
import { PlayView } from "@/components/PlayView";
import "../../explore/explore.css";

export default function PlayPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <>
      <AppHeader active="explore" />
      <Suspense fallback={<main className="workspace" role="status">Oyun açılıyor…</main>}>
        <PlayView params={params} />
      </Suspense>
    </>
  );
}
