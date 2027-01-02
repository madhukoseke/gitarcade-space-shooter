import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Page not found · Commitfall: Space Shooter",
};

export default function NotFound() {
  return (
    <main className="flex min-h-dvh items-center justify-center p-6">
      <div className="panel w-full max-w-md p-8 text-center">
        <p className="display text-lg text-amber">Lost in space</p>
        <p className="mt-3 text-sm text-text">There&apos;s nothing at this address.</p>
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
