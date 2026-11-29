"use client";

import type { DebugStats } from "@/components/game/DebugStats";

/** Performance readout shown with `?debug=1`. */
export function DebugOverlay({ stats }: { stats: DebugStats }) {
  return (
    <pre
      ref={(el) => stats.attach(el)}
      data-testid="debug-overlay"
      className="pointer-events-none absolute bottom-24 left-3 z-40 rounded border border-line bg-black/75 px-2 py-1 text-[10px] leading-4 text-cyan"
    >
      measuring…
    </pre>
  );
}
