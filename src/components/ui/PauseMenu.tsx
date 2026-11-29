"use client";

import { useRef } from "react";
import { audio } from "@/lib/audio/AudioManager";
import { useSettingsStore } from "@/stores/settingsStore";
import { ControlsList } from "./ControlsList";
import { useInertBackground } from "./useInertBackground";

/** Audio and effects preferences. Persisted in localStorage. */
export function SettingsControls() {
  const {
    muted, volume, reducedEffects, quality, autoFire, setMuted, setVolume, setReducedEffects, setQuality, setAutoFire,
  } = useSettingsStore();
  return (
    <div className="grid gap-3 text-left text-xs">
      <label className="flex min-h-11 items-center justify-between gap-4">
        <span>Volume</span>
        <input
          type="range"
          min={0}
          max={100}
          value={Math.round(volume * 100)}
          onChange={(e) => {
            setVolume(Number(e.target.value) / 100);
            audio.init();
            audio.play("ready");
          }}
          className="range w-40"
          aria-valuetext={`${Math.round(volume * 100)} percent`}
        />
      </label>
      <label className="flex min-h-11 items-center justify-between gap-4">
        <span>Mute sound</span>
        <input type="checkbox" checked={muted} onChange={(e) => setMuted(e.target.checked)} className="h-6 w-6 accent-[#39d353]" />
      </label>
      <label className="flex min-h-11 items-center justify-between gap-4">
        <span>
          Reduced effects
          <span className="block text-[10px] text-muted">No camera shake, bloom or screen flash</span>
        </span>
        <input type="checkbox" checked={reducedEffects} onChange={(e) => setReducedEffects(e.target.checked)} className="h-6 w-6 accent-[#39d353]" />
      </label>
      <label className="flex min-h-11 items-center justify-between gap-4">
        <span>Graphics quality</span>
        <select
          value={quality}
          onChange={(e) => setQuality(e.target.value as "auto" | "high" | "low")}
          className="min-h-11 rounded border border-line bg-black/60 px-2 py-1 text-text"
        >
          <option value="auto">Auto</option>
          <option value="high">High</option>
          <option value="low">Low</option>
        </select>
      </label>
      <label className="flex min-h-11 items-center justify-between gap-4">
        <span>
          Auto-fire
          <span className="block text-[10px] text-muted">Fires the laser whenever an enemy is lined up</span>
        </span>
        <select
          value={autoFire}
          onChange={(e) => setAutoFire(e.target.value as "auto" | "on" | "off")}
          className="min-h-11 rounded border border-line bg-black/60 px-2 py-1 text-text"
        >
          <option value="auto">Auto (touch only)</option>
          <option value="on">On</option>
          <option value="off">Off</option>
        </select>
      </label>
    </div>
  );
}

interface PauseMenuProps {
  onResume: () => void;
  onRestart: () => void;
  onQuit: () => void;
}

export function PauseMenu({ onResume, onRestart, onQuit }: PauseMenuProps) {
  // Keeps Tab inside the menu: the HUD and canvas behind it are inert while paused.
  const overlay = useRef<HTMLDivElement>(null);
  useInertBackground(overlay);
  return (
    <div ref={overlay} className="absolute inset-0 z-30 flex items-center justify-center bg-black/65 p-4">
      <div className="panel pop-in max-h-full w-full max-w-md overflow-y-auto p-6" role="dialog" aria-modal="true" aria-labelledby="pause-title">
        <h2 id="pause-title" className="display text-center text-xl font-black text-text">
          Paused
        </h2>
        <div className="mt-5 flex flex-col gap-3">
          <button type="button" className="btn btn-primary" onClick={onResume} autoFocus>
            Resume
          </button>
          <button type="button" className="btn" onClick={onRestart}>
            Restart run
          </button>
          <button type="button" className="btn" onClick={onQuit}>
            Quit to title
          </button>
        </div>
        <hr className="my-5 border-line" />
        <SettingsControls />
        <hr className="my-5 border-line" />
        <ControlsList compact />
      </div>
    </div>
  );
}
