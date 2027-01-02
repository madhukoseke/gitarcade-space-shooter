import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import GameClient from "@/components/game/GameClient";
import { normalizeRouteUsername } from "@/lib/github/validation";
import { pageMetadata } from "@/lib/site";

/**
 * Invalid names render the "Unknown pilot" page through notFound(). Next marks
 * it noindex, and sends a 404 status when the check runs before streaming starts.
 */
async function Game({ params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  const normalized = normalizeRouteUsername(username);
  if (!normalized.ok) notFound();
  return <GameClient username={normalized.username} />;
}

export async function generateMetadata({ params }: { params: Promise<{ username: string }> }): Promise<Metadata> {
  const { username } = await params;
  const normalized = normalizeRouteUsername(username);
  if (!normalized.ok) notFound();
  const name = normalized.username;
  return pageMetadata({
    path: `/play/${encodeURIComponent(name)}`,
    title: `@${name} · Commitfall: Space Shooter`,
    description: `Fly through @${name}'s GitHub contribution calendar as a 3D arcade shooter.`,
  });
}

export default function PlayPage({ params }: { params: Promise<{ username: string }> }) {
  return (
    <Suspense fallback={<main className="game-root" />}>
      <Game params={params} />
    </Suspense>
  );
}
