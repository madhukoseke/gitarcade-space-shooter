import Link from "next/link";

/** Shown instead of the game when the browser can't run WebGL. */
export function WebGLRequired() {
  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center p-6" data-testid="webgl-required">
      <div className="panel w-full max-w-md p-8 text-center" role="alert">
        <p className="display text-lg text-amber">3D graphics unavailable</p>
        <p className="mt-3 text-sm text-text">
          This game needs WebGL, and your browser couldn&apos;t start it. Try turning on hardware acceleration in your
          browser settings, updating your browser, or opening the game in another browser.
        </p>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
          <Link href="/" className="btn">
            Back to title
          </Link>
          <a href="" className="btn btn-primary">
            Try again
          </a>
        </div>
      </div>
    </div>
  );
}
