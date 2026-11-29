import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import GameClient from "@/components/game/GameClient";
import { normalizeRouteUsername } from "@/lib/github/validation";

async function Game({ params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  const normalized = normalizeRouteUsername(username);
  if (!normalized.ok) {
    return (
      <main className="flex min-h-dvh items-center justify-center p-6">
        <div className="panel max-w-md p-8 text-center" role="alert">
          <p className="display text-lg text-amber">Unknown pilot</p>
          <p className="mt-3 text-sm">{normalized.message}</p>
          <Link href="/" className="btn btn-primary mt-6">
            Back to title
          </Link>
        </div>
      </main>
    );
  }
  return <GameClient username={normalized.username} />;
}

export async function generateMetadata({ params }: { params: Promise<{ username: string }> }): Promise<Metadata> {
  const { username } = await params;
  const normalized = normalizeRouteUsername(username);
  if (!normalized.ok) return { title: "GitArcade: Space Shooter" };
  const title = `@${normalized.username} · GitArcade: Space Shooter`;
  const description = `Fly through @${normalized.username}'s GitHub contribution calendar as a 3D arcade shooter.`;
  return { title, description, openGraph: { title, description }, twitter: { card: "summary_large_image", title, description } };
}

export default function PlayPage({ params }: { params: Promise<{ username: string }> }) {
  return (
    <Suspense fallback={<main className="game-root" />}>
      <Game params={params} />
    </Suspense>
  );
}
