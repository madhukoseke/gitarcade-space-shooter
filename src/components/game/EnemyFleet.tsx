"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { CONFIG } from "@/game/core/GameConfig";
import { ENEMY_TYPES, type EnemyType } from "@/game/types/EnemyTypes";
import { FLASH_DURATION, nextFlashStart } from "./flash";
import { useGame } from "./GameContext";
import { buildEnemyGeometry } from "./geometry";

const TYPE_INDEX: Record<EnemyType, number> = { drone: 0, scout: 1, armored: 2, elite: 3 };

/** GitHub-inspired greens, one per contribution level. */
const BASE_COLORS: Record<EnemyType, THREE.Color> = {
  drone: new THREE.Color("#1f8a44"),
  scout: new THREE.Color("#27ad55"),
  armored: new THREE.Color("#39d353"),
  elite: new THREE.Color("#7dffa0"),
};
const EMISSIVE: Record<EnemyType, string> = {
  drone: "#0e4429",
  scout: "#006d32",
  armored: "#1a7f37",
  elite: "#26a641",
};
const MINION_COLOR = new THREE.Color("#ff6a8a");
/** Hit feedback: bright, but not a full white-out. */
const HIT_COLOR = new THREE.Color(2, 2, 2);
/** Steady highlight while a ship winds up a dive. */
const TELEGRAPH_COLOR = new THREE.Color(2.2, 2.2, 2.2);
const PEAK_COLOR = new THREE.Color(2.4, 1.8, 0.35);
/** Length of the dive wind-up in EnemyAISystem; the ship is highlighted during it. */
const WINDUP = 0.35;

/** All enemies of one class share a geometry, a material and one draw call. */
export function EnemyFleet() {
  const { engine, reducedEffects } = useGame();
  const meshes = useRef<(THREE.InstancedMesh | null)[]>([]);
  const geometries = useMemo(() => ENEMY_TYPES.map(buildEnemyGeometry), []);
  const materials = useMemo(
    () =>
      ENEMY_TYPES.map(
        (type) =>
          new THREE.MeshStandardMaterial({
            color: "#ffffff",
            emissive: EMISSIVE[type],
            emissiveIntensity: type === "elite" ? 1.6 : 1.1,
            metalness: 0.35,
            roughness: 0.4,
          }),
      ),
    [],
  );
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const countsRef = useRef([0, 0, 0, 0]);
  const crown = useRef<THREE.Mesh>(null);
  /** When each pooled enemy's current hit flash started, for rate limiting. */
  const flashStarts = useRef(new Float64Array(engine.enemies.length).fill(-10));

  useEffect(
    () => () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
    [geometries, materials],
  );

  useFrame(() => {
    const t = performance.now() / 1000;
    const reveal = engine.fleetReveal;
    const counts = countsRef.current;
    let peakFound = false;
    counts[0] = counts[1] = counts[2] = counts[3] = 0;
    const starts = flashStarts.current;
    for (let slot = 0; slot < engine.enemies.length; slot++) {
      const e = engine.enemies[slot];
      if (!e.active) {
        starts[slot] = -10;
        continue;
      }
      const ti = TYPE_INDEX[e.type];
      const mesh = meshes.current[ti];
      if (!mesh) continue;
      const i = counts[ti]++;
      const bob = e.state === "IDLE" ? Math.sin(t * 1.7 + e.col * 1.3 + e.row * 0.7) * 0.05 : 0;
      dummy.position.set(e.x, e.y + bob, e.z);
      const diving = e.state === "ATTACKING";
      dummy.rotation.set(
        0.3,
        diving ? THREE.MathUtils.clamp(e.vx * 0.1, -0.8, 0.8) : Math.sin(t * 0.9 + e.row) * 0.18,
        diving ? e.vx * 0.05 : 0,
      );
      dummy.scale.setScalar(reveal * (1 + Math.max(0, e.hitFlash) * 1.6));
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      // A dive starts with a short wind-up; a steady highlight (one flash per dive,
      // never a strobe) makes the attack readable.
      const telegraph = diving && e.timer < WINDUP;
      // Hit flashes are rate-limited per ship to three a second, and off with reduced effects.
      starts[slot] = nextFlashStart(starts[slot], e.hitFlash > 0 && !reducedEffects, t);
      const hit = t - starts[slot] < FLASH_DURATION;
      mesh.setColorAt(
        i,
        telegraph ? TELEGRAPH_COLOR : hit ? HIT_COLOR : e.peak ? PEAK_COLOR : e.minion ? MINION_COLOR : BASE_COLORS[e.type],
      );
      if (e.peak && crown.current) {
        peakFound = true;
        crown.current.position.set(e.x, e.y + 0.62 + bob, e.z + 0.1);
        crown.current.rotation.set(Math.PI / 2 - 0.3, 0, t * 2);
        crown.current.scale.setScalar(reveal);
      }
    }
    if (crown.current) crown.current.visible = peakFound;
    for (let ti = 0; ti < 4; ti++) {
      const mesh = meshes.current[ti];
      if (!mesh) continue;
      mesh.count = counts[ti];
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  });

  return (
    <>
      {ENEMY_TYPES.map((type, i) => (
        <instancedMesh
          key={type}
          ref={(m) => {
            meshes.current[i] = m;
          }}
          args={[geometries[i], materials[i], CONFIG.pools.enemies]}
          frustumCulled={false}
        />
      ))}
      {/* Crown over the Peak Day ship: shape and colour both mark it. */}
      <mesh ref={crown} visible={false}>
        <torusGeometry args={[0.32, 0.06, 6, 5]} />
        <meshBasicMaterial color={[2.6, 2, 0.4]} toneMapped={false} />
      </mesh>
    </>
  );
}
