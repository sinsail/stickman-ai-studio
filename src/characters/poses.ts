/**
 * The skeleton and its pose library. Angles are degrees from "hanging straight down"; positive swings toward
 * the way the character faces. R is the near side, L the far side. Feet are always solved back onto the floor.
 */
import { clamp, deg, ease, lerp, noise, rad, type Pt } from '../animation-engine/math';

export interface Build {
  head: number;
  body: number;
  limb: number;
}
export interface Pose {
  lean: number;
  tilt: number;
  shL: number;
  elL: number;
  shR: number;
  elR: number;
  hipL: number;
  knL: number;
  hipR: number;
  knR: number;
  dy: number;
  squash: number;
  rot: number;
}
export const REST: Pose = {
  lean: 0,
  tilt: 0,
  shL: -20,
  elL: 8,
  shR: 20,
  elR: -8,
  hipL: -9,
  knL: 0,
  hipR: 9,
  knR: 0,
  dy: 0,
  squash: 1,
  rot: 0,
};
const G = { head: 45, neck: 5, torso: 98, upper: 53, fore: 51, thigh: 58, shin: 58 };
export const geometry = (b: Build) => ({
  head: G.head * b.head,
  neck: G.neck,
  torso: G.torso * b.body,
  upper: G.upper * b.limb,
  fore: G.fore * b.limb,
  thigh: G.thigh * b.limb,
  shin: G.shin * b.limb,
});
/** Height in rig units of the reference build. */
export const RIG_HEIGHT = 2 * G.head + G.neck + G.torso + G.thigh + G.shin;

export interface Skeleton {
  hip: Pt;
  chest: Pt;
  head: Pt;
  elL: Pt;
  haL: Pt;
  elR: Pt;
  haR: Pt;
  knL: Pt;
  ftL: Pt;
  knR: Pt;
  ftR: Pt;
  headR: number;
}
const down = (o: Pt, a: number, len: number): Pt => ({
  x: o.x + Math.sin(rad(a)) * len,
  y: o.y + Math.cos(rad(a)) * len,
});

export function skeleton(p: Pose, b: Build): Skeleton {
  const g = geometry(b);
  const hip = { x: 0, y: 0 };
  const chest = { x: Math.sin(rad(p.lean)) * g.torso, y: -Math.cos(rad(p.lean)) * g.torso };
  const sh = { x: chest.x * 0.93, y: chest.y * 0.93 };
  const ha = p.lean * 0.6 + p.tilt;
  const head = {
    x: chest.x + Math.sin(rad(ha)) * (g.head + g.neck),
    y: chest.y - Math.cos(rad(ha)) * (g.head + g.neck),
  };
  const elL = down(sh, p.shL, g.upper),
    haL = down(elL, p.shL + p.elL, g.fore);
  const elR = down(sh, p.shR, g.upper),
    haR = down(elR, p.shR + p.elR, g.fore);
  const knL = down(hip, p.hipL, g.thigh),
    ftL = down(knL, p.hipL - p.knL, g.shin);
  const knR = down(hip, p.hipR, g.thigh),
    ftR = down(knR, p.hipR - p.knR, g.shin);
  const s: Skeleton = { hip, chest: sh, head, elL, haL, elR, haR, knL, ftL, knR, ftR, headR: g.head };
  const floor = Math.max(ftL.y, ftR.y, hip.y) + p.dy;
  for (const k of ['hip', 'chest', 'head', 'elL', 'haL', 'elR', 'haR', 'knL', 'ftL', 'knR', 'ftR'] as const)
    s[k] = { x: s[k].x, y: s[k].y - floor };
  return s;
}

/** Two-bone IK: arm angles that put a hand on a target given in shoulder space. */
export function reach(target: Pt, b: Build, bend: 1 | -1 = 1): [number, number] {
  const g = geometry(b);
  const d = clamp(Math.hypot(target.x, target.y), 6, g.upper + g.fore - 0.5);
  const baseA = Math.atan2(target.x, target.y);
  const up = baseA - bend * Math.acos(clamp((g.upper ** 2 + d ** 2 - g.fore ** 2) / (2 * g.upper * d), -1, 1));
  const k = Math.hypot(target.x, target.y) > d ? d / Math.hypot(target.x, target.y) : 1;
  const ex = Math.sin(up) * g.upper,
    ey = Math.cos(up) * g.upper;
  let el = deg(Math.atan2(target.x * k - ex, target.y * k - ey) - up);
  while (el > 180) el -= 360;
  while (el < -180) el += 360;
  return [deg(up), el];
}
const arms = (b: Build, L: Pt | null, R: Pt | null, bendL: 1 | -1 = -1, bendR: 1 | -1 = 1): Partial<Pose> => {
  const out: Partial<Pose> = {};
  if (L) [out.shL, out.elL] = reach(L, b, bendL);
  if (R) [out.shR, out.elR] = reach(R, b, bendR);
  return out;
};
/** A point on the head in shoulder space: u right, v up, in head radii. */
const onHead = (b: Build, u: number, v: number, lean = 0): Pt => {
  const g = geometry(b);
  return { x: u * g.head + Math.sin(rad(lean)) * (g.head + 10), y: -(0.07 * g.torso + g.neck + g.head) - v * g.head };
};

export interface PoseCtx {
  t: number;
  dur: number;
  phase: number;
  build: Build;
  aim?: Pt;
  seed: number;
}
const S = Math.sin,
  C = Math.cos;
type P = Partial<Pose>;
const once = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
const breathe = (t: number, seed: number): P => ({
  shL: -20 - S(t * 2.1 + seed * 9) * 3,
  shR: 20 + S(t * 2.1 + seed * 9) * 3,
  lean: noise(t * 0.4, seed) * 2.5,
  tilt: noise(t * 0.55, seed + 3) * 5,
  squash: 1 + S(t * 2.1 + seed * 9) * 0.008,
});

export const POSES: Record<string, (c: PoseCtx) => P> = {
  idle: ({ t, seed }) => breathe(t, seed),
  look: ({ t, seed }) => breathe(t, seed),
  talk: ({ t, seed }) => {
    const beat = S(t * 5.2),
      side = S(t * 1.3 + seed * 5);
    const r = clamp(side * 1.6 + 0.6),
      l = clamp(-side * 1.6 + 0.6);
    return {
      shR: lerp(22, 46, r) + beat * 6,
      elR: lerp(-10, 78, r) + S(t * 5.2 + 0.7) * 16 * r,
      shL: lerp(-22, -46, l) - beat * 6,
      elL: lerp(10, -78, l) - S(t * 5.2 + 0.4) * 16 * l,
      tilt: S(t * 2.6) * 5,
      lean: 2 + S(t * 1.3) * 3,
    };
  },
  explain: ({ t }) => {
    const k = 0.5 + 0.5 * S(t * 1.7);
    return {
      shR: lerp(52, 78, k),
      elR: lerp(48, 26, k) + S(t * 4) * 6,
      shL: lerp(-24, -58, 1 - k),
      elL: lerp(14, -52, 1 - k),
      tilt: S(t * 1.7) * 6,
      lean: S(t * 1.7) * 3,
    };
  },
  think: ({ t, build }) => ({
    ...arms(build, { x: 14, y: 46 }, onHead(build, 0.42 + S(t * 3) * 0.05, -0.92), -1, 1),
    tilt: 7 + S(t * 1.1) * 4,
    lean: -3,
    hipL: -5,
    hipR: 11,
  }),
  point: ({ t, build, aim }) => {
    const a = aim ?? { x: 100, y: -40 },
      len = Math.hypot(a.x, a.y) || 1,
      jab = 0.93 + 0.07 * S(t * 7);
    const full = (geometry(build).upper + geometry(build).fore) * jab;
    return {
      ...arms(
        build,
        { x: -22, y: geometry(build).torso * 0.75 },
        { x: (a.x / len) * full, y: (a.y / len) * full },
        1,
        1,
      ),
      lean: 6,
      tilt: 3,
      hipR: 13,
      hipL: -11,
    };
  },
  surprised: ({ t }) => {
    const hop = S(once(t, 0, 0.32) * Math.PI);
    return {
      shL: -98 + S(t * 24) * 4,
      elL: -42,
      shR: 98 - S(t * 24) * 4,
      elR: 42,
      lean: -11,
      dy: hop * 34,
      hipL: -17,
      hipR: 19,
      squash: 1 + hop * 0.07,
    };
  },
  shock: ({ t, build }) => ({
    ...arms(build, onHead(build, -0.93, -0.3), onHead(build, 0.93, -0.3), -1, 1),
    lean: -6 + S(t * 46) * 1.4,
    tilt: S(t * 41) * 1.8,
    hipL: -12,
    hipR: 12,
    knL: -6,
    knR: 6,
  }),
  laugh: ({ t, build }) => {
    const h = Math.abs(S(t * 9));
    return {
      ...arms(build, { x: 12, y: 52 }, { x: 18, y: 60 }, 1, -1),
      lean: -10 + S(t * 2.3) * 15,
      tilt: -9 + S(t * 9) * 6,
      dy: h * 5,
      knL: 10,
      knR: 10,
      squash: 1 - h * 0.03,
    };
  },
  celebrate: ({ t }) => {
    const j = Math.abs(S(t * 6.2));
    return {
      shL: -118 + S(t * 12.4) * 12,
      elL: -38,
      shR: 118 - S(t * 12.4) * 12,
      elR: 38,
      dy: j * 42,
      hipL: -12 - j * 14,
      hipR: 12 + j * 14,
      knL: j * 26,
      knR: j * 26,
      squash: 0.94 + j * 0.1,
      tilt: S(t * 6.2) * 7,
    };
  },
  dance: ({ t }) => {
    const b = S(t * 7),
      s = S(t * 3.5);
    return {
      shL: -70 - s * 60,
      elL: -60 + b * 18,
      shR: 70 - s * 60,
      elR: 60 + b * 18,
      lean: s * 13,
      tilt: -s * 14,
      hipL: -12 + s * 8,
      hipR: 12 + s * 8,
      knL: 12 + b * 12,
      knR: 12 - b * 12,
    };
  },
  wave: ({ t }) => ({ shR: 112, elR: 44 + S(t * 13) * 26, shL: -24, elL: 10, tilt: 7, lean: 3 }),
  shrug: ({ t, dur }) => {
    const k = ease.back(once(t, 0, 0.28)) * (1 - ease.inOut(once(t, dur - 0.35, dur)));
    return {
      shL: lerp(-20, -48, k),
      elL: lerp(8, -84, k),
      shR: lerp(20, 48, k),
      elR: lerp(-8, 84, k),
      tilt: 13 * k,
      squash: 1 + 0.03 * k,
    };
  },
  scratch: ({ t, build }) => ({
    ...arms(build, null, onHead(build, 0.86 + S(t * 17) * 0.1, 0.62), -1, 1),
    tilt: -8 + S(t * 2) * 3,
    lean: -2,
  }),
  facepalm: ({ t, build }) => {
    const hit = ease.out(once(t, 0, 0.22));
    return {
      ...arms(build, { x: 16, y: 50 }, onHead(build, 0.2, 0.05), 1, 1),
      tilt: 16 * hit + S(t * 5) * 3,
      lean: 8 * hit,
    };
  },
  panic: ({ t }) => ({
    shL: -116 + S(t * 23) * 24,
    elL: -34 + C(t * 21) * 26,
    shR: 116 + C(t * 22) * 24,
    elR: 34 + S(t * 20) * 26,
    lean: S(t * 9) * 9,
    tilt: S(t * 12) * 9,
    hipL: 26 * S(t * 19),
    knL: 38 * clamp(C(t * 19)),
    hipR: -26 * S(t * 19),
    knR: 38 * clamp(-C(t * 19)),
    dy: 3 * Math.abs(S(t * 19)),
  }),
  cry: ({ t, build }) => ({
    ...arms(build, onHead(build, -0.42, -0.05), onHead(build, 0.42, -0.05), -1, 1),
    lean: 11,
    tilt: 14 + S(t * 11) * 4,
    knL: 8,
    knR: 8,
    squash: 1 - Math.abs(S(t * 11)) * 0.02,
  }),
  angry: ({ t }) => {
    const s = clamp(S(t * 7.5));
    return { shL: -32, elL: 48, shR: 32, elR: -48, lean: 9 + S(t * 38) * 0.9, tilt: 4, hipR: 9 + s * 30, knR: s * 50 };
  },
  stomp: ({ t }) => {
    const k = S(once(t, 0.1, 0.5) * Math.PI) + S(once(t, 0.6, 1) * Math.PI);
    return { shL: -36, elL: 52, shR: 36, elR: -52, lean: 10, hipR: 9 + k * 42, knR: k * 66 };
  },
  scared: ({ t, build }) => ({
    ...arms(build, onHead(build, -0.3, -0.85, 14), onHead(build, 0.5, -0.85, 14), -1, 1),
    lean: 14 + S(t * 43) * 1.6,
    tilt: S(t * 39) * 2.4,
    hipL: 26,
    knL: 52,
    hipR: 40,
    knR: 58,
  }),
  type: ({ t }) => ({
    shR: 40 + S(t * 21) * 5,
    elR: 52 + S(t * 21) * 10,
    shL: 32 + S(t * 19 + 2) * 5,
    elL: 56 + S(t * 19 + 2) * 10,
    lean: 9,
    tilt: 5 + S(t * 3) * 3,
  }),
  push: ({ t }) => {
    const w = t * 5;
    return {
      shR: 82,
      elR: 10,
      shL: 74,
      elL: 12,
      lean: 29 + S(w * 2) * 2,
      tilt: -8,
      hipL: -32 + 26 * S(w),
      knL: 34 * clamp(C(w)) + 6,
      hipR: -32 - 26 * S(w),
      knR: 34 * clamp(-C(w)) + 6,
    };
  },
  pull: ({ t }) => {
    const w = S(t * 4.5);
    return {
      shR: 88,
      elR: 4 + w * 8,
      shL: 80,
      elL: 6 + w * 8,
      lean: -26 + w * 4,
      tilt: 9,
      hipL: 14,
      knL: 20 + w * 7,
      hipR: 44,
      knR: 8,
    };
  },
  lift: ({ t }) => ({
    shL: -112 + S(t * 13) * 2,
    elL: -60,
    shR: 112 + S(t * 13) * 2,
    elR: 60,
    knL: 8 + S(t * 13) * 3,
    knR: 8 - S(t * 13) * 3,
    hipL: -14,
    hipR: 18,
  }),
  carry: ({ t }) => ({ shR: 38 + S(t * 3) * 2, elR: 52, shL: 30 + S(t * 3) * 2, elL: 58, lean: -7 }),
  throw: ({ t }) => {
    const wind = ease.out(once(t, 0, 0.3)),
      go = ease.back(once(t, 0.3, 0.5));
    return {
      shR: lerp(lerp(20, -115, wind), 108, go),
      elR: lerp(-52 * wind, 8, go),
      shL: lerp(-20, 60, wind) * (1 - go) - 40 * go,
      lean: lerp(-16 * wind, 20, go),
      hipR: 9 + 16 * go,
    };
  },
  kick: ({ t }) => {
    const w = ease.out(once(t, 0, 0.25)),
      g = ease.back(once(t, 0.25, 0.42)),
      b = ease.inOut(once(t, 0.55, 0.8));
    return {
      hipR: lerp(lerp(lerp(9, -46, w), 84, g), 9, b),
      knR: lerp(lerp(48 * w, 0, g), 0, b),
      lean: lerp(lerp(8 * w, -18, g), 0, b),
      shL: 55 * g * (1 - b) - 20,
      shR: -55 * g * (1 - b) + 20,
    };
  },
  sit: ({ t, seed }) => ({
    hipL: 78,
    knL: 80,
    hipR: 88,
    knR: 86,
    shL: 14,
    elL: 42,
    shR: 24,
    elR: 34,
    lean: 2 + S(t * 1.6 + seed) * 1.6,
    tilt: noise(t * 0.5, seed) * 6,
  }),
  sleep: ({ t }) => ({
    hipL: 78,
    knL: 80,
    hipR: 88,
    knR: 86,
    shL: 8,
    elL: 24,
    shR: 14,
    elR: 22,
    lean: 13 + S(t * 1.7) * 3,
    tilt: 24 + S(t * 1.7) * 7,
  }),
  fall: ({ t, dur }) => {
    const d = ease.bounce(once(t, 0.08, 0.7)),
      up = ease.inOut(once(t, dur - 0.55, dur));
    return {
      rot: -86 * d * (1 - up),
      shL: lerp(-110, -20, up),
      elL: -20 * (1 - up),
      shR: lerp(110, 20, up),
      elR: 20 * (1 - up),
      hipL: -16,
      hipR: 22,
      dy: S(once(t, 0, 0.4) * Math.PI) * 20,
    };
  },
  nod: ({ t }) => ({ tilt: 9 + S(t * 14) * 11, lean: 3 }),
  shakehead: ({ t }) => ({ tilt: S(t * 13) * 11, shL: -26, elL: 48, shR: 26, elR: -48 }),
  clap: ({ t }) => {
    const k = Math.abs(S(t * 11));
    return { shR: 46 + k * 16, elR: 40 + k * 20, shL: 46 - k * 14, elL: 40 - k * 6, lean: 3, dy: k * 3 };
  },
  flex: ({ t }) => {
    const k = S(t * 6) * 8;
    return {
      shL: -88,
      elL: -98 + k,
      shR: 88,
      elR: 98 - k,
      lean: S(t * 3) * 4,
      tilt: S(t * 3) * 6,
      squash: 1.02 + S(t * 6) * 0.012,
    };
  },
  bow: ({ t, dur }) => {
    const k = S(once(t, 0, dur) * Math.PI) ** 0.6;
    return { lean: 58 * k, tilt: 12 * k, shR: 20 + 44 * k, elR: 60 * k, shL: -20 - 58 * k };
  },
  dab: ({ t }) => {
    const k = ease.back(once(t, 0, 0.2));
    return { shL: lerp(-20, -118, k), elL: 0, shR: lerp(20, 118, k), elR: lerp(0, -152, k), tilt: 24 * k, lean: 9 * k };
  },
  jump: ({ t }) => {
    const cr = S(once(t, 0, 0.24) * Math.PI),
      air = once(t, 0.2, 0.68),
      land = S(once(t, 0.66, 0.92) * Math.PI),
      h = S(air * Math.PI);
    return {
      dy: h * 112,
      squash: 1 - 0.15 * cr + 0.1 * h - 0.16 * land,
      shL: -30 - 88 * h + 24 * cr,
      shR: 30 + 88 * h - 24 * cr,
      elL: -10,
      elR: 10,
      hipL: 24 * cr - 22 * h + 22 * land - 9,
      hipR: 40 * cr + 24 * h + 34 * land + 9,
      knL: 52 * cr + 34 * h + 46 * land,
      knR: 52 * cr + 34 * h + 46 * land,
      lean: 10 * cr,
    };
  },
  walk: ({ phase: w }) => ({
    hipL: 27 * S(w),
    knL: 42 * clamp(C(w)) + 4,
    hipR: -27 * S(w),
    knR: 42 * clamp(-C(w)) + 4,
    shL: -31 * S(w),
    elL: 20,
    shR: 31 * S(w),
    elR: 20,
    lean: 5,
    tilt: S(w * 2) * 3,
  }),
  run: ({ phase: w }) => ({
    hipL: 12 + 47 * S(w),
    knL: 82 * clamp(C(w)) + 12,
    hipR: 12 - 47 * S(w),
    knR: 82 * clamp(-C(w)) + 12,
    shL: -56 * S(w),
    elL: 84,
    shR: 56 * S(w),
    elR: 84,
    lean: 17,
    dy: 15 * Math.abs(C(w)),
    tilt: -4,
  }),
  sneak: ({ phase: w }) => ({
    hipL: 24 + 30 * S(w),
    knL: 62 * clamp(C(w)) + 28,
    hipR: 24 - 30 * S(w),
    knR: 62 * clamp(-C(w)) + 28,
    shL: 42,
    elL: 74,
    shR: 58,
    elR: 66,
    lean: 23,
    tilt: -11,
  }),
};
export const STRIDE = { walk: 212, run: 400, sneak: 178 } as const;

export function poseOf(name: string, c: PoseCtx, push = 1): Pose {
  const raw = { ...REST, ...(POSES[name] ?? POSES.idle)(c) };
  if (push === 1) return raw;
  const out = { ...raw };
  // Reaching poses must still touch their target, so arms are exempt from exaggeration there.
  const reachy = ['think', 'shock', 'scratch', 'facepalm', 'cry', 'scared', 'laugh', 'point'].includes(name);
  for (const k of Object.keys(REST) as (keyof Pose)[]) {
    if (
      k === 'rot' ||
      k.startsWith('kn') ||
      k.startsWith('hip') ||
      (reachy && (k.startsWith('sh') || k.startsWith('el')))
    )
      continue;
    out[k] = REST[k] + (raw[k] - REST[k]) * (k.startsWith('sh') || k.startsWith('el') ? 1 + (push - 1) * 0.35 : push);
  }
  return out;
}
export function mixPose(a: Pose, b: Pose, t: number): Pose {
  const out = {} as Pose;
  for (const k of Object.keys(a) as (keyof Pose)[]) out[k] = lerp(a[k], b[k], t);
  return out;
}
