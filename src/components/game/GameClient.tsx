"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { CONFIG } from "@/game/core/GameConfig";
import { GameEngine } from "@/game/core/GameEngine";
import { InputManager } from "@/game/core/InputManager";
import { arenaForAspect, generateWorld } from "@/game/generation/SectorGenerator";
import { ReplayRecorder } from "@/game/replay";
import type { ContributionProfile } from "@/game/types/ContributionTypes";
import { createInput, type DifficultyMode } from "@/game/types/GameTypes";
import { audio } from "@/lib/audio/AudioManager";
import { createDemoProfile } from "@/lib/github/demo";
import { API_ERRORS } from "@/lib/github/errors";
import { profileSchema } from "@/lib/github/validation";
import { useGameStore, type LoadError } from "@/stores/gameStore";
import { resolveAutoFire, resolveQuality, useSettingsStore } from "@/stores/settingsStore";
import { DebugOverlay } from "@/components/ui/DebugOverlay";
import { KillTags } from "@/components/ui/KillTags";
import { Briefing } from "@/components/ui/Briefing";
import { GameHUD } from "@/components/ui/GameHUD";
import { LoadErrorScreen, LoadingScreen } from "@/components/ui/LoadingScreen";
import { PauseMenu } from "@/components/ui/PauseMenu";
import { ReadyOverlay } from "@/components/ui/ReadyOverlay";
import { GameOver, VictoryScreen } from "@/components/ui/ResultScreen";
import { TouchControls } from "@/components/ui/TouchControls";
import { useMediaQuery } from "@/components/ui/useMediaQuery";
import { WebGLRequired } from "@/components/ui/WebGLRequired";
import { CanvasBoundary } from "./CanvasBoundary";
import { DebugStats } from "./DebugStats";
import type { SimulationMode } from "./GameContext";
import { TagLayer } from "./TagLayer";
import { useEngineEvents } from "./useEngineEvents";
import { detectWebGL, useWebGLSupport } from "./webgl";

const loadGameCanvas = () => import("./GameCanvas");
const GameCanvas = dynamic(loadGameCanvas, { ssr: false });

class LoadFailure extends Error {
  constructor(readonly detail: LoadError) {
    super(detail.message);
  }
}

async function fetchProfile(username: string, signal: AbortSignal): Promise<ContributionProfile> {
  let response: Response;
  try {
    response = await fetch(`/api/github/contributions?username=${encodeURIComponent(username)}`, { signal });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new LoadFailure({ code: "NETWORK", message: API_ERRORS.NETWORK.message });
  }
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const err = (body as { error?: { code?: unknown; message?: unknown } } | null)?.error;
    throw new LoadFailure({
      code: typeof err?.code === "string" ? err.code : "UPSTREAM",
      message: typeof err?.message === "string" ? err.message : API_ERRORS.UPSTREAM.message,
    });
  }
  const parsed = profileSchema.safeParse(body);
  if (!parsed.success) throw new LoadFailure({ code: "MALFORMED", message: API_ERRORS.MALFORMED.message });
  return parsed.data;
}

function simulationMode(): SimulationMode {
  const phase = useGameStore.getState().phase;
  if (phase === "PLAYING" || phase === "GAME_OVER" || phase === "VICTORY") return "run";
  if (phase === "INTRO" || phase === "READY") return "effects";
  return "frozen";
}

/** `?debug=1` turns on the performance overlay. Read once on the client. */
function debugRequested(): boolean {
  if (typeof window === "undefined") return false;
  return new URLSearchParams(window.location.search).get("debug") === "1";
}

interface GameClientProps {
  username: string;
  demo?: boolean;
}

/** Owns one play session: loading, the engine, input, audio and all overlays. */
export default function GameClient({ username, demo = false }: GameClientProps) {
  const router = useRouter();
  const phase = useGameStore((s) => s.phase);
  const profile = useGameStore((s) => s.profile);
  const error = useGameStore((s) => s.error);
  const result = useGameStore((s) => s.result);
  const best = useGameStore((s) => s.best);
  const introStage = useGameStore((s) => s.introStage);
  const stormReady = useGameStore((s) => (s.hud?.energy ?? 0) >= 100);
  const qualitySetting = useSettingsStore((s) => s.quality);
  const reducedEffects = useSettingsStore((s) => s.reducedEffects);
  const difficulty = useSettingsStore((s) => s.difficulty);
  const autoFireSetting = useSettingsStore((s) => s.autoFire);
  const touch = useMediaQuery("(pointer: coarse)");
  const [engine, setEngine] = useState<GameEngine | null>(null);
  const input = useMemo(() => new InputManager(), []);
  const tags = useMemo(() => new TagLayer(), []);
  const [debug] = useState(() => (debugRequested() ? new DebugStats() : undefined));
  const quality = useMemo(() => resolveQuality(qualitySetting), [qualitySetting]);
  const autoFire = resolveAutoFire(autoFireSetting, touch);

  // Load contribution data, generate the world, create the engine.
  useEffect(() => {
    const store = useGameStore.getState();
    const controller = new AbortController();
    store.resetSession();
    store.setPhase("LOADING_GITHUB");
    // Start downloading the renderer (three.js and the scene) now, in parallel
    // with the GitHub fetch, instead of after it. The dynamic() above reuses it.
    if (detectWebGL()) loadGameCanvas().catch(() => undefined);
    (async () => {
      try {
        const loaded = demo ? createDemoProfile() : await fetchProfile(username, controller.signal);
        if (controller.signal.aborted) return;
        store.setProfile(loaded);
        store.setPhase("GENERATING_WORLD");
        const arena = arenaForAspect(window.innerWidth / Math.max(1, window.innerHeight));
        const world = generateWorld(loaded.username, loaded.calendar.weeks, arena);
        const created = new GameEngine({
          sectors: world.sectors,
          arena,
          seed: world.seed,
          particleCap: resolveQuality(useSettingsStore.getState().quality) === "high" ? CONFIG.pools.particles : 260,
          mode: useSettingsStore.getState().difficulty,
        });
        // Records every simulated step so the server can verify the run later.
        // The engine restarts the recording on restart and difficulty change.
        created.recorder = new ReplayRecorder();
        created.setFleetReveal(0);
        setEngine(created);
        store.setHud(created.hud());
        store.setPhase("INTRO");
      } catch (err) {
        if (controller.signal.aborted) return;
        store.setError(err instanceof LoadFailure ? err.detail : { code: "UPSTREAM", message: API_ERRORS.UPSTREAM.message });
        store.setPhase("IDLE");
      }
    })();
    return () => {
      controller.abort();
      setEngine(null);
      useGameStore.getState().resetSession();
    };
  }, [username, demo]);

  const togglePause = useCallback(() => {
    const store = useGameStore.getState();
    if (store.phase === "PLAYING") {
      if (store.setPhase("PAUSED")) audio.suspend();
    } else if (store.phase === "PAUSED") {
      if (store.setPhase("PLAYING")) audio.resume();
    }
  }, []);

  useEngineEvents(engine, profile?.username, tags);

  // Hit-stop is a screen-freeze effect, so reduced effects turns it off.
  useEffect(() => {
    engine?.setHitStopEnabled(!reducedEffects);
  }, [engine, reducedEffects]);

  // Gamepads have no events for button state, so poll while one is connected.
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      input.pollGamepad();
      raf = window.requestAnimationFrame(tick);
    };
    const start = () => {
      if (!raf) raf = window.requestAnimationFrame(tick);
    };
    const stop = () => {
      if (navigator.getGamepads?.().some((p) => p?.connected)) return;
      window.cancelAnimationFrame(raf);
      raf = 0;
    };
    if (navigator.getGamepads?.().some((p) => p?.connected)) start();
    window.addEventListener("gamepadconnected", start);
    window.addEventListener("gamepaddisconnected", stop);
    return () => {
      window.removeEventListener("gamepadconnected", start);
      window.removeEventListener("gamepaddisconnected", stop);
      window.cancelAnimationFrame(raf);
    };
  }, [input]);

  // Keyboard input, pause on tab switch, and cleanup of listeners and audio.
  useEffect(() => {
    input.setPauseHandler(togglePause);
    input.attach();
    const pauseIfHidden = () => {
      if (document.hidden && useGameStore.getState().phase === "PLAYING") togglePause();
    };
    // Switching windows (alt-tab, a notification, devtools) also pauses: keys can't reach the game then.
    const pauseOnBlur = () => {
      if (useGameStore.getState().phase === "PLAYING") togglePause();
    };
    document.addEventListener("visibilitychange", pauseIfHidden);
    window.addEventListener("blur", pauseOnBlur);
    return () => {
      input.setPauseHandler(null);
      input.detach();
      document.removeEventListener("visibilitychange", pauseIfHidden);
      window.removeEventListener("blur", pauseOnBlur);
      audio.dispose();
    };
  }, [input, togglePause]);

  useEffect(() => {
    input.setEnabled(phase === "PLAYING");
  }, [input, phase]);

  // Rotating the device mid-run: the arena keeps the layout it was built with (and
  // letterboxes), so pause rather than let the player take hits while turning it.
  useEffect(() => {
    if (!engine) return;
    const pauseOnRotate = () => {
      const portrait = arenaForAspect(window.innerWidth / Math.max(1, window.innerHeight)).portrait;
      if (portrait !== engine.arena.portrait && useGameStore.getState().phase === "PLAYING") togglePause();
    };
    window.addEventListener("resize", pauseOnRotate);
    return () => window.removeEventListener("resize", pauseOnRotate);
  }, [engine, togglePause]);

  // Apply persisted audio preferences.
  useEffect(() => {
    const apply = (s: { muted: boolean; volume: number }) => {
      audio.setMuted(s.muted);
      audio.setVolume(s.volume);
    };
    apply(useSettingsStore.getState());
    return useSettingsStore.subscribe(apply);
  }, []);

  // Auto-fire: hold the trigger whenever something is lined up ahead.
  const merged = useRef(createInput());
  const getInput = useCallback(() => {
    if (!autoFire || !engine) return input.state;
    const out = merged.current;
    Object.assign(out, input.state);
    out.fire = input.state.fire || engine.hasTargetAhead();
    return out;
  }, [autoFire, engine, input]);

  const changeDifficulty = useCallback(
    (mode: DifficultyMode) => {
      useSettingsStore.getState().setDifficulty(mode);
      if (!engine || engine.mode === mode) return;
      engine.setMode(mode);
      useGameStore.getState().setHud(engine.hud());
    },
    [engine],
  );

  const launch = useCallback(() => {
    audio.init();
    useGameStore.getState().setIntroStage("running");
  }, []);

  const skipIntro = useCallback(() => {
    useGameStore.getState().setPhase("READY");
  }, []);

  const startPlaying = useCallback(() => {
    useGameStore.getState().setPhase("PLAYING");
  }, []);

  const restart = useCallback(() => {
    if (!engine) return;
    audio.init();
    audio.resume();
    engine.reset();
    engine.setFleetReveal(1);
    input.clear();
    tags.clear();
    const store = useGameStore.getState();
    store.setResult(null);
    store.setHud(engine.hud());
    store.setPhase("READY");
  }, [engine, input, tags]);

  const webgl = useWebGLSupport();
  const [canvasFailed, setCanvasFailed] = useState(false);
  const onCanvasFail = useCallback(() => {
    setCanvasFailed(true);
    audio.suspend();
  }, []);

  const quit = useCallback(() => {
    router.push("/");
  }, [router]);

  const showHud = profile && engine && (phase === "READY" || phase === "PLAYING" || phase === "PAUSED");

  // Without WebGL there is nothing to play; say so instead of crashing the page.
  if (!webgl || canvasFailed) {
    return (
      <main className="game-root" data-phase={phase} data-testid="game-root">
        <WebGLRequired />
      </main>
    );
  }

  return (
    <main className="game-root" data-phase={phase} data-testid="game-root">
      {engine && profile ? (
        <div className="absolute inset-0">
          <CanvasBoundary onFail={onCanvasFail}>
          <GameCanvas
            engine={engine}
            getInput={getInput}
            mode={simulationMode}
            quality={quality}
            reducedEffects={reducedEffects}
            weeks={profile.calendar.weeks}
            label={`Space shooter battlefield for ${profile.username}`}
            tags={tags}
            debug={debug}
          />
          </CanvasBoundary>
        </div>
      ) : null}
      {engine ? <KillTags tags={tags} /> : null}
      {debug && engine ? <DebugOverlay stats={debug} /> : null}

      {phase === "LOADING_GITHUB" || phase === "GENERATING_WORLD" ? (
        <LoadingScreen username={username} generating={phase === "GENERATING_WORLD"} />
      ) : null}
      {phase === "IDLE" && error ? <LoadErrorScreen error={error} username={username} /> : null}

      {phase === "INTRO" && profile && engine ? (
        <Briefing
          profile={profile}
          sectorCount={engine.sectors.length}
          running={introStage === "running"}
          touch={touch}
          difficulty={difficulty}
          autoFire={autoFire}
          peak={engine.sectors.find((s) => s.peak)?.peak ?? null}
          onDifficulty={changeDifficulty}
          onLaunch={launch}
          onSkip={skipIntro}
        />
      ) : null}

      {showHud ? (
        <GameHUD profile={profile} weeksPerSector={CONFIG.sector.weeks} reducedEffects={reducedEffects} onPause={togglePause} />
      ) : null}
      {phase === "READY" && engine ? <ReadyOverlay sectorLabel="SECTOR 01" onDone={startPlaying} /> : null}
      {touch && engine && (phase === "PLAYING" || phase === "READY") ? <TouchControls input={input} stormReady={stormReady} autoFire={autoFire} /> : null}

      {phase === "PAUSED" ? <PauseMenu onResume={togglePause} onRestart={restart} onQuit={quit} /> : null}
      {phase === "GAME_OVER" && result && profile ? (
        <GameOver profile={profile} result={result} best={best} onPlayAgain={restart} onQuit={quit} />
      ) : null}
      {phase === "VICTORY" && result && profile ? (
        <VictoryScreen profile={profile} result={result} best={best} onPlayAgain={restart} onQuit={quit} />
      ) : null}
    </main>
  );
}
