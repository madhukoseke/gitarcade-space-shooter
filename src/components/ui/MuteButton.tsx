"use client";

import { useLayoutEffect } from "react";
import { audio } from "@/lib/audio/AudioManager";
import { useSettingsStore } from "@/stores/settingsStore";

function isFormField(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  return el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable;
}

/**
 * Toggles sound with the M key while mounted. A layout effect, so the key works
 * as soon as the button is on screen (a passive effect attaches after paint,
 * and an M pressed in between was lost).
 */
function useMuteKey(): void {
  useLayoutEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.code !== "KeyM" || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
      if (isFormField(event.target)) return;
      const { muted, setMuted } = useSettingsStore.getState();
      setMuted(!muted);
      audio.init();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}

/** Sound on/off button for the HUD and briefing. Also binds the M key. */
export function MuteButton({ className = "" }: { className?: string }) {
  const muted = useSettingsStore((s) => s.muted);
  const setMuted = useSettingsStore((s) => s.setMuted);
  useMuteKey();
  return (
    <button
      type="button"
      className={`btn pointer-events-auto min-h-11 min-w-11 px-3 py-1 ${className}`}
      onClick={() => {
        setMuted(!muted);
        // A tap is a user gesture, so it may also unlock audio on iOS.
        audio.init();
      }}
      aria-pressed={muted}
      aria-label="Mute sound"
      aria-keyshortcuts="M"
      title="Mute sound (M)"
      data-testid="mute-button"
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" />
        {muted ? <path d="M17 9l5 6M22 9l-5 6" /> : <path d="M17 8.5a5 5 0 0 1 0 7M19.5 6a8.5 8.5 0 0 1 0 12" />}
      </svg>
    </button>
  );
}
