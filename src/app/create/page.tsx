import { AppHeader } from "@/components/AppHeader";
import { CreateStudio } from "@/components/CreateStudio";
import { Suspense } from "react";
import "./studio.css";

export default function CreatePage() {
  return (
    <>
      <AppHeader active="create" />
      <Suspense fallback={<main className="workspace" role="status">Stüdyo açılıyor…</main>}>
        <CreateStudio live={process.env.NODE_ENV === "development" && process.env.MOCK_AI === "0"} />
      </Suspense>
    </>
  );
}
