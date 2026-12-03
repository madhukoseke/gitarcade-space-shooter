import type { Metadata } from "next";
import { BoardPage } from "@/components/leaderboard/BoardPage";
import { DEMO_USERNAME } from "@/lib/github/demo";
import { pageMetadata } from "@/lib/site";

export const metadata: Metadata = pageMetadata({
  path: "/demo/leaderboard",
  title: "Demo leaderboard · GitArcade: Space Shooter",
  description: "Top verified scores on the GitArcade demo battlefield.",
});

export default function DemoLeaderboardPage() {
  return <BoardPage username={DEMO_USERNAME} demo />;
}
