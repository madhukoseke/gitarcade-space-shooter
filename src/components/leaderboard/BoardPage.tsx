import Link from "next/link";
import { BoardView } from "./BoardView";

/** Page frame shared by the live and demo leaderboards. */
export function BoardPage({ username, demo }: { username: string; demo: boolean }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-6 px-4 py-10 sm:px-6">
      <p>
        <Link href="/" className="text-xs text-muted underline underline-offset-4 hover:text-text">
          ← Back to title
        </Link>
      </p>
      <header className="text-center">
        <h1 className="display text-2xl font-black text-text">Leaderboard</h1>
        <p className="mt-2 text-sm font-bold text-cyan">{demo ? "Demo battlefield" : `@${username}'s battlefield`}</p>
        {demo ? <p className="text-[11px] font-bold tracking-widest text-amber">SIMULATED DATA</p> : null}
      </header>
      <BoardView target={{ username, demo }} />
    </main>
  );
}
