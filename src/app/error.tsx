"use client";

import { useEffect } from "react";
import Link from "next/link";
import { reportClientError } from "@/lib/telemetry/reportError";

/** Fallback for unexpected errors below the root layout. */
export default function Error({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error("[commitfall] page error", error);
    reportClientError("page", error);
  }, [error]);

  return (
    <main className="flex min-h-dvh items-center justify-center p-6">
      <div className="panel w-full max-w-md p-8 text-center" role="alert">
        <p className="display text-lg text-amber">System malfunction</p>
        <p className="mt-3 text-sm text-text">Something went wrong while loading this page.</p>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
          <button type="button" className="btn btn-primary" onClick={() => retry()}>
            Try again
          </button>
          <Link href="/" className="btn">
            Back to title
          </Link>
        </div>
      </div>
    </main>
  );
}
