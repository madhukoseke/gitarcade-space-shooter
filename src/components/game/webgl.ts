"use client";

import { useSyncExternalStore } from "react";

let supported: boolean | null = null;

/**
 * True when the browser can create a WebGL context. Checked once per page;
 * the probe context is released straight away so it doesn't count against
 * the browser's context limit.
 */
export function detectWebGL(): boolean {
  if (supported !== null) return supported;
  try {
    const canvas = document.createElement("canvas");
    const gl = (canvas.getContext("webgl2") ?? canvas.getContext("webgl")) as WebGLRenderingContext | null;
    supported = gl !== null;
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
  } catch {
    supported = false;
  }
  return supported;
}

const noopSubscribe = () => () => {};

/** WebGL support for rendering. Assumes support during server rendering. */
export function useWebGLSupport(): boolean {
  return useSyncExternalStore(noopSubscribe, detectWebGL, () => true);
}
