import type { Metadata } from "next";
import GameClient from "@/components/game/GameClient";
import { DEMO_USERNAME } from "@/lib/github/demo";
import { pageMetadata } from "@/lib/site";

export const metadata: Metadata = pageMetadata({
  path: "/demo",
  title: "Demo · Commitfall: Space Shooter",
  description: "Play Commitfall with simulated contribution data. No GitHub username needed.",
});

/** Demo mode: same game, simulated calendar, clearly labelled as such. */
export default function DemoPage() {
  return <GameClient username={DEMO_USERNAME} demo />;
}
