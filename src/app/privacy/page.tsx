import type { Metadata } from "next";
import Link from "next/link";
import { pageMetadata } from "@/lib/site";

export const metadata: Metadata = pageMetadata({
  path: "/privacy",
  title: "Privacy · Commitfall: Space Shooter",
  description: "What Commitfall stores and fetches: no accounts, no cookies, no analytics; leaderboard entries only when you submit one.",
});

/** Plain-language privacy note. Update it whenever analytics, accounts or new data sources are added. */
export default function PrivacyPage() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-2xl flex-col gap-6 px-6 py-12 text-sm leading-relaxed">
      <p>
        <Link href="/" className="text-xs text-muted underline underline-offset-4 hover:text-text">
          ← Back to title
        </Link>
      </p>
      <h1 className="display text-2xl font-black text-text">Privacy</h1>
      <p className="text-muted">Short version: the game doesn&apos;t know who you are, and doesn&apos;t try to find out.</p>

      <section aria-labelledby="privacy-collect">
        <h2 id="privacy-collect" className="display mb-2 text-sm font-bold text-neon">
          What we don&apos;t collect
        </h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>There are no accounts and no sign-in.</li>
          <li>The site sets no cookies.</li>
          <li>There are no analytics, ads or tracking scripts.</li>
        </ul>
      </section>

      <section aria-labelledby="privacy-browser">
        <h2 id="privacy-browser" className="display mb-2 text-sm font-bold text-neon">
          What stays in your browser
        </h2>
        <p>
          Your settings (sound, effects, graphics, difficulty), your personal best scores and the last leaderboard
          callsign you used are saved in this browser&apos;s local storage. They never leave your device. Clearing site data removes them.
        </p>
      </section>

      <section aria-labelledby="privacy-github">
        <h2 id="privacy-github" className="display mb-2 text-sm font-bold text-neon">
          GitHub data
        </h2>
        <p>
          When you enter a username, our server fetches that profile&apos;s public contribution calendar, name and avatar
          from GitHub&apos;s public API. Only public profile data is used. The response is cached on the server and the
          CDN for up to one hour, so repeat visits don&apos;t call GitHub again. Nothing is stored after that.
        </p>
      </section>

      <section aria-labelledby="privacy-leaderboard">
        <h2 id="privacy-leaderboard" className="display mb-2 text-sm font-bold text-neon">
          Leaderboard
        </h2>
        <p>
          Submitting a score is optional. When you do, your browser sends the run&apos;s recorded controls and the
          battlefield&apos;s calendar so the server can replay the run and check it. The recording is used for that
          check and then discarded. What is stored, and shown publicly on that battlefield&apos;s board, is the
          callsign you chose, the score, and the run&apos;s stats (rating, sector reached, enemies destroyed, survival
          time) with the date. Pick a callsign that doesn&apos;t identify you if you&apos;d rather stay anonymous.
          Your IP address is used briefly, in server memory, to limit how often scores can be submitted; it is not
          stored with your entry.
        </p>
      </section>

      <section aria-labelledby="privacy-errors">
        <h2 id="privacy-errors" className="display mb-2 text-sm font-bold text-neon">
          Error reports
        </h2>
        <p>
          If the page or the 3D view crashes, your browser sends a short report to our server: the error message, the
          page path and your browser family (for example &ldquo;safari mobile&rdquo;, without versions). It goes into
          the server logs so we can fix the problem, and isn&apos;t sent to any third party.
        </p>
      </section>

      <section aria-labelledby="privacy-hosting">
        <h2 id="privacy-hosting" className="display mb-2 text-sm font-bold text-neon">
          Hosting
        </h2>
        <p>
          The site is hosted on Vercel, which keeps standard request logs (including IP addresses) for security and
          operations. We don&apos;t combine those logs with anything else.
        </p>
      </section>

      <p className="text-xs text-muted">
        Commitfall is a fan project and is not affiliated with GitHub. The source is open on{" "}
        <a
          className="underline underline-offset-2 hover:text-text"
          href="https://github.com/madhukoseke/gitarcade-space-shooter"
          rel="noreferrer noopener"
          target="_blank"
        >
          GitHub
        </a>
        .
      </p>
    </main>
  );
}
