"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { mulberry32 } from "@/game/generation/SeedGenerator";
import { useGame } from "./GameContext";

const STAR_VERTEX = /* glsl */ `
  attribute float aSize;
  attribute float aSpeed;
  attribute vec3 aTint;
  uniform float uTime;
  uniform float uRange;
  uniform float uPixelRatio;
  varying float vAlpha;
  varying vec3 vTint;
  void main() {
    vec3 p = position;
    p.y = mod(p.y - uTime * aSpeed + uRange * 0.5, uRange) - uRange * 0.5;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = aSize * uPixelRatio * (60.0 / -mv.z);
    vAlpha = 0.45 + 0.55 * fract(aSize * 7.31);
    vTint = aTint;
  }
`;

// Crisp pinpoints: a bright core with only a thin falloff, no soft halo.
const STAR_FRAGMENT = /* glsl */ `
  varying float vAlpha;
  varying vec3 vTint;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = (1.0 - smoothstep(0.12, 0.5, d)) * vAlpha;
    gl_FragColor = vec4(vTint, a);
  }
`;

/** Mostly white stars with a few faintly blue or warm ones, like a real sky. */
const TINTS: [number, number, number][] = [
  [1, 1, 1],
  [1, 1, 1],
  [1, 1, 1],
  [0.78, 0.86, 1],
  [1, 0.93, 0.8],
];

/** Plain black sky with a procedural starfield. One draw call for all stars. */
export function SpaceEnvironment() {
  const { quality, reducedEffects } = useGame();
  const count = quality === "high" ? 2000 : 900;
  const range = 90;

  const geometry = useMemo(() => {
    const rng = mulberry32(1337);
    const positions = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const speeds = new Float32Array(count);
    const tints = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const depth = rng();
      positions[i * 3] = (rng() - 0.5) * 150;
      positions[i * 3 + 1] = (rng() - 0.5) * range;
      positions[i * 3 + 2] = -8 - depth * 70;
      // Most stars are tiny; about one in twenty is a brighter one.
      sizes[i] = rng() < 0.05 ? 1.8 + rng() * 1.2 : 0.4 + rng() * 0.9;
      speeds[i] = 0.6 + (1 - depth) * 2.4;
      tints.set(TINTS[Math.floor(rng() * TINTS.length)], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    g.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
    g.setAttribute("aSpeed", new THREE.BufferAttribute(speeds, 1));
    g.setAttribute("aTint", new THREE.BufferAttribute(tints, 3));
    return g;
  }, [count]);

  const uniforms = useMemo(
    () => ({ uTime: { value: 0 }, uRange: { value: range }, uPixelRatio: { value: 1 } }),
    [],
  );
  const starMaterial = useRef<THREE.ShaderMaterial>(null);

  useEffect(
    () => () => {
      geometry.dispose();
    },
    [geometry],
  );

  useFrame((state, delta) => {
    const u = starMaterial.current?.uniforms;
    if (!u) return;
    u.uTime.value += reducedEffects ? delta * 0.25 : delta;
    u.uPixelRatio.value = state.gl.getPixelRatio();
  });

  return (
    <>
      <color attach="background" args={["#000000"]} />
      <points geometry={geometry} frustumCulled={false}>
        <shaderMaterial
          ref={starMaterial}
          vertexShader={STAR_VERTEX}
          fragmentShader={STAR_FRAGMENT}
          uniforms={uniforms}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </points>
    </>
  );
}
