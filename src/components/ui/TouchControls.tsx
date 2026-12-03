"use client";

import { useRef, type PointerEvent as ReactPointerEvent } from "react";
import type { InputManager } from "@/game/core/InputManager";

const RADIUS = 52;

const knobTransform = (x: number, y: number) => `translate(calc(-50% + ${x}px), calc(-50% + ${y}px))`;

function Joystick({ input }: { input: InputManager }) {
  // The knob moves on every pointer event; write its transform directly rather than re-render.
  const knob = useRef<HTMLDivElement>(null);
  const pointer = useRef<number | null>(null);
  const origin = useRef({ x: 0, y: 0 });
  const setKnob = (x: number, y: number) => {
    if (knob.current) knob.current.style.transform = knobTransform(x, y);
  };

  const move = (e: ReactPointerEvent<HTMLDivElement>) => {
    let dx = e.clientX - origin.current.x;
    let dy = e.clientY - origin.current.y;
    const len = Math.hypot(dx, dy);
    if (len > RADIUS) {
      dx = (dx / len) * RADIUS;
      dy = (dy / len) * RADIUS;
    }
    setKnob(dx, dy);
    input.setAxis(dx / RADIUS, -dy / RADIUS);
  };

  const release = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (pointer.current !== e.pointerId) return;
    pointer.current = null;
    setKnob(0, 0);
    input.setAxis(0, 0);
  };

  return (
    <div
      className="pointer-events-auto relative h-36 w-36 touch-none rounded-full border border-edge bg-white/5"
      role="application"
      aria-label="Virtual joystick: drag to move the ship"
      onPointerDown={(e) => {
        if (pointer.current !== null) return;
        pointer.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        const rect = e.currentTarget.getBoundingClientRect();
        origin.current = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
        move(e);
      }}
      onPointerMove={(e) => {
        if (pointer.current === e.pointerId) move(e);
      }}
      onPointerUp={release}
      onPointerCancel={release}
    >
      <div
        ref={knob}
        className="absolute left-1/2 top-1/2 h-14 w-14 rounded-full border border-cyan bg-cyan/25"
        style={{ transform: knobTransform(0, 0) }}
      />
    </div>
  );
}

function HoldButton({
  label, hint, onChange, className = "",
}: { label: string; hint: string; onChange: (down: boolean) => void; className?: string }) {
  return (
    <button
      type="button"
      aria-label={hint}
      className={`pointer-events-auto flex touch-none select-none items-center justify-center rounded-full border font-bold tracking-wider active:scale-95 ${className}`}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        onChange(true);
      }}
      onPointerUp={() => onChange(false)}
      onPointerCancel={() => onChange(false)}
      onContextMenu={(e) => e.preventDefault()}
    >
      {label}
    </button>
  );
}

/** On-screen controls for touch devices: joystick plus action buttons. */
export function TouchControls({ input, stormReady, autoFire }: { input: InputManager; stormReady: boolean; autoFire: boolean }) {
  return (
    <div className="safe-pad pointer-events-none absolute inset-x-0 bottom-0 z-20 flex items-end justify-between pb-4">
      <Joystick input={input} />
      <div className="grid grid-cols-2 items-end gap-2">
        <HoldButton
          label="STORM"
          hint="Code Storm special attack"
          onChange={(d) => input.setButton("special", d)}
          className={`h-14 w-14 text-[11px] ${stormReady ? "border-neon bg-neon/25 text-neon" : "border-edge bg-white/5 text-muted"}`}
        />
        <HoldButton
          label="DASH"
          hint="Dash"
          onChange={(d) => input.setButton("dash", d)}
          className="h-14 w-14 border-edge bg-white/5 text-[11px] text-text"
        />
        <HoldButton
          label="PLASMA"
          hint="Plasma Blast"
          onChange={(d) => input.setButton("plasma", d)}
          className="h-14 w-14 border-edge bg-white/5 text-[11px] text-text"
        />
        <HoldButton
          label={autoFire ? "AUTO" : "FIRE"}
          hint={autoFire ? "Fire laser (auto-fire is on; hold to fire anyway)" : "Fire laser (hold)"}
          onChange={(d) => input.setButton("fire", d)}
          className="h-20 w-20 border-cyan bg-cyan/20 text-sm text-cyan"
        />
      </div>
    </div>
  );
}
