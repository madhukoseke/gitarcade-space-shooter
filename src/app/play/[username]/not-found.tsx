import Link from "next/link";

/** Shown for /play/<name> when the name can't be a GitHub username. */
export default function UnknownPilot() {
  return (
    <main className="flex min-h-dvh items-center justify-center p-6">
      <div className="panel max-w-md p-8 text-center" role="alert">
        <h1 className="display text-lg text-amber">Unknown pilot</h1>
        <p className="mt-3 text-sm">
          That isn&apos;t a GitHub username. Usernames use letters, numbers and single hyphens (max 39 characters).
        </p>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
          <Link href="/" className="btn btn-primary">
            Back to title
          </Link>
          <Link href="/demo" className="btn">
            Play demo
          </Link>
        </div>
      </div>
    </main>
  );
}
