"use client";

import { TAG_SLOTS, type TagLayer } from "@/components/game/TagLayer";

/**
 * DOM nodes for floating kill labels. Positions and text are written by
 * TagLayer every frame; this component renders once. Decorative only: the
 * same information reaches screen readers through the result recap.
 */
export function KillTags({ tags }: { tags: TagLayer }) {
  return (
    <div className="pointer-events-none absolute inset-0 z-[5] overflow-hidden" aria-hidden>
      {Array.from({ length: TAG_SLOTS }, (_, i) => (
        <div
          key={i}
          ref={(el) => tags.attach(i, el)}
          className="kill-tag absolute left-0 top-0 whitespace-nowrap text-center opacity-0"
        >
          <span className="block text-[11px] font-bold" />
          <span className="block text-[10px]" />
        </div>
      ))}
    </div>
  );
}
