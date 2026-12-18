import { AppHeader } from "@/components/AppHeader";
import { ExploreFeed } from "@/components/ExploreFeed";
import "./explore.css";

export default function ExplorePage() {
  return (
    <>
      <AppHeader active="explore" />
      <ExploreFeed />
    </>
  );
}
