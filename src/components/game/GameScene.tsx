"use client";

import { useFrame } from "@react-three/fiber";
import { Bloom, EffectComposer } from "@react-three/postprocessing";
import type { ContributionWeek } from "@/game/types/ContributionTypes";
import { Boss } from "./Boss";
import { EnemyFleet } from "./EnemyFleet";
import { GameCamera } from "./GameCamera";
import { useGame } from "./GameContext";
import { IntroSequence } from "./IntroSequence";
import { ParticleSystem, PowerUps, StormRing } from "./ParticleSystem";
import { PlayerShip } from "./PlayerShip";
import { ProjectileSystem } from "./ProjectileSystem";
import { SpaceEnvironment } from "./SpaceEnvironment";

/** Samples frame time and draw calls for `?debug=1`. Runs first so it sees whole frames. */
function PerfProbe() {
  const { engine, debug } = useGame();
  useFrame(({ gl }, delta) => {
    debug?.frame(delta, gl, engine);
  }, -2);
  return null;
}

/** Positions floating kill labels after the camera has moved this frame. */
function TagProjector() {
  const { tags } = useGame();
  useFrame(({ camera, size }, delta) => {
    tags?.update(Math.min(delta, 0.1), camera, size.width, size.height);
  });
  return null;
}

/** The single place the simulation is advanced. Runs before every renderer. */
function Simulation() {
  const { engine, getInput, mode } = useGame();
  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1);
    const m = mode();
    if (m === "run") engine.update(dt, getInput(dt));
    else if (m === "effects") engine.tickEffects(dt);
  }, -1);
  return null;
}

/** `bloom` is decided by GameCanvas: high quality, effects on, and not stepped down for speed. */
export function GameScene({ weeks, bloom }: { weeks?: ContributionWeek[]; bloom: boolean }) {
  const { tags, debug } = useGame();
  return (
    <>
      {debug ? <PerfProbe /> : null}
      <Simulation />
      <GameCamera />
      <SpaceEnvironment />
      <ambientLight intensity={0.7} />
      <directionalLight position={[4, -6, 10]} intensity={1.8} />
      <directionalLight position={[-6, 8, 6]} intensity={0.6} color="#6fd3ff" />
      <EnemyFleet />
      <PlayerShip />
      <ProjectileSystem />
      <PowerUps />
      <StormRing />
      <Boss />
      <ParticleSystem />
      {tags ? <TagProjector /> : null}
      {weeks ? <IntroSequence weeks={weeks} /> : null}
      {bloom ? (
        <EffectComposer multisampling={0}>
          <Bloom mipmapBlur intensity={0.85} luminanceThreshold={0.62} luminanceSmoothing={0.25} />
        </EffectComposer>
      ) : null}
    </>
  );
}
