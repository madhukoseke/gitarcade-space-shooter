/**
 * Deterministic math for the simulation.
 *
 * `Math.sin`, `Math.cos`, `Math.atan2` and `Math.hypot` are "implementation
 * approximated" in JavaScript: V8, JavaScriptCore and SpiderMonkey may return
 * results that differ in the last bit, and one bit is enough to make a replay
 * drift. These versions use only `+ - * /`, `Math.round` and `Math.sqrt`, which
 * IEEE 754 defines exactly, so every engine gets bit-identical results.
 *
 * Accuracy is within about 1e-15 of `Math.*`. Only gameplay code needs these;
 * rendering can keep using `Math.*`.
 */

// Cody-Waite split of pi/2 (fdlibm constants): k * PIO2_HI is exact for |k| < 2^20.
const INV_PIO2 = 6.36619772367581382433e-1;
const PIO2_HI = 1.57079632673412561417;
const PIO2_LO = 6.07710050650619224932e-11;
const HALF_PI = Math.PI / 2;
const QUARTER_PI = Math.PI / 4;
const TAN_PI_8 = 0.41421356237309503;

// Taylor coefficients, |r| <= pi/4.
const S3 = -1 / 6, S5 = 1 / 120, S7 = -1 / 5040, S9 = 1 / 362880, S11 = -1 / 39916800,
  S13 = 1 / 6227020800, S15 = -1 / 1307674368000;
const C2 = -1 / 2, C4 = 1 / 24, C6 = -1 / 720, C8 = 1 / 40320, C10 = -1 / 3628800,
  C12 = 1 / 479001600, C14 = -1 / 87178291200, C16 = 1 / 20922789888000;

function sinPoly(r: number): number {
  const z = r * r;
  return r + r * z * (S3 + z * (S5 + z * (S7 + z * (S9 + z * (S11 + z * (S13 + z * S15))))));
}

function cosPoly(r: number): number {
  const z = r * r;
  return 1 + z * (C2 + z * (C4 + z * (C6 + z * (C8 + z * (C10 + z * (C12 + z * (C14 + z * C16)))))));
}

/** Reduces x to r in [-pi/4, pi/4] and the quadrant k mod 4. */
function reduce(x: number): [number, number] {
  const k = Math.round(x * INV_PIO2);
  const r = x - k * PIO2_HI - k * PIO2_LO;
  return [r, ((k % 4) + 4) % 4];
}

export function dsin(x: number): number {
  if (!Number.isFinite(x)) return NaN;
  const [r, q] = reduce(x);
  switch (q) {
    case 0: return sinPoly(r);
    case 1: return cosPoly(r);
    case 2: return -sinPoly(r);
    default: return -cosPoly(r);
  }
}

export function dcos(x: number): number {
  if (!Number.isFinite(x)) return NaN;
  const [r, q] = reduce(x);
  switch (q) {
    case 0: return cosPoly(r);
    case 1: return -sinPoly(r);
    case 2: return -cosPoly(r);
    default: return sinPoly(r);
  }
}

/** atan series for |t| <= tan(pi/8); 20 terms, error below 1e-17. */
function atanSeries(t: number): number {
  const z = t * t;
  let acc = 0;
  for (let n = 19; n >= 1; n--) acc = (n % 2 === 0 ? 1 : -1) / (2 * n + 1) + z * acc;
  return t * (1 + z * acc);
}

export function datan(x: number): number {
  if (Number.isNaN(x)) return NaN;
  const negative = x < 0;
  let t = negative ? -x : x;
  const invert = t > 1;
  if (invert) t = 1 / t;
  let offset = 0;
  if (t > TAN_PI_8) {
    offset = QUARTER_PI;
    t = (t - 1) / (t + 1);
  }
  let r = offset + atanSeries(t);
  if (invert) r = HALF_PI - r;
  return negative ? -r : r;
}

export function datan2(y: number, x: number): number {
  if (Number.isNaN(x) || Number.isNaN(y)) return NaN;
  if (x > 0) return datan(y / x);
  if (x < 0) return y >= 0 ? datan(y / x) + Math.PI : datan(y / x) - Math.PI;
  if (y > 0) return HALF_PI;
  if (y < 0) return -HALF_PI;
  return 0;
}

export function dhypot(x: number, y: number): number {
  return Math.sqrt(x * x + y * y);
}
