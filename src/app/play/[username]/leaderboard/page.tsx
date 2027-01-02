import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BoardPage } from "@/components/leaderboard/BoardPage";
import { normalizeRouteUsername } from "@/lib/github/validation";
import { pageMetadata } from "@/lib/site";

async function Board({ params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  const normalized = normalizeRouteUsername(username);
  if (!normalized.ok) notFound();
  return <BoardPage username={normalized.username} demo={false} />;
}

export async function generateMetadata({ params }: { params: Promise<{ username: string }> }): Promise<Metadata> {
  const { username } = await params;
  const normalized = normalizeRouteUsername(username);
  if (!normalized.ok) notFound();
  const name = normalized.username;
  return pageMetadata({
    path: `/play/${encodeURIComponent(name)}/leaderboard`,
    title: `Leaderboard · @${name} · Commitfall: Space Shooter`,
    description: `Top verified scores on @${name}'s GitHub contribution battlefield.`,
  });
}

/** Top scores for one battlefield. The scores load in the browser; the frame is static. */
export default function LeaderboardPage({ params }: { params: Promise<{ username: string }> }) {
  return (
    <Suspense fallback={<main className="min-h-dvh" />}>
      <Board params={params} />
    </Suspense>
  );
}
