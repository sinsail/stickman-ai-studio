export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const ease = {
  linear: (t: number) => t,
  inOut: (t: number) => {
    t = clamp(t);
    return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
  },
  out: (t: number) => 1 - (1 - clamp(t)) ** 3,
  in: (t: number) => clamp(t) ** 3,
  /** Overshoots then settles: the "cartoon" ease. */
  back: (t: number, s = 1.9) => {
    t = clamp(t);
    return 1 + (s + 1) * (t - 1) ** 3 + s * (t - 1) ** 2;
  },
  elastic: (t: number) => {
    t = clamp(t);
    return t === 0 || t === 1 ? t : 2 ** (-9 * t) * Math.sin((t * 9 - 0.75) * ((2 * Math.PI) / 3)) + 1;
  },
  bounce: (t: number) => {
    t = clamp(t);
    const n = 7.5625,
      d = 2.75;
    if (t < 1 / d) return n * t * t;
    if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75;
    if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375;
    return n * (t -= 2.625 / d) * t + 0.984375;
  },
};
export const rad = (d: number) => (d * Math.PI) / 180;
export const deg = (r: number) => (r * 180) / Math.PI;
export const seedOf = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967296;
};
/** Deterministic pseudo random 0..1: renders must be identical on every worker. */
export const rnd = (n: number, seed = 0) => {
  const x = Math.sin(n * 127.1 + seed * 311.7 + 74.7) * 43758.5453;
  return x - Math.floor(x);
};
export const noise = (t: number, seed = 0) => {
  const i = Math.floor(t),
    f = t - i;
  return lerp(rnd(i, seed), rnd(i + 1, seed), f * f * (3 - 2 * f)) * 2 - 1;
};
export interface Pt {
  x: number;
  y: number;
}
