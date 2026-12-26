/** A tiny synthesiser: every sound effect is generated from maths, so there is nothing to license or download. */
import { SR } from './pcm';
import { rnd } from '../animation-engine/math';

const TAU = Math.PI * 2;
type Env = (t: number) => number;
const make = (sec: number, f: (t: number, i: number) => number) => {
  const n = Math.floor(sec * SR),
    o = new Float32Array(n);
  for (let i = 0; i < n; i++) o[i] = f(i / SR, i) * Math.min(1, (n - i) / 240) * Math.min(1, i / 48);
  return o;
};
/** Oscillator with a gliding pitch (phase-continuous). */
const glide = (sec: number, hz: Env, amp: Env, wave: (p: number) => number = Math.sin) => {
  let ph = 0;
  return make(sec, (t) => {
    ph += (TAU * hz(t)) / SR;
    return wave(ph) * amp(t);
  });
};
const noiseAt = (i: number) => rnd(i, 0.37) * 2 - 1;
/** Noise through a swept two-pole band-pass filter. */
const swoosh = (sec: number, hz: Env, q: number, amp: Env) => {
  let l = 0,
    b = 0;
  return make(sec, (t, i) => {
    const f = 2 * Math.sin(Math.PI * Math.min(0.22, hz(t) / SR));
    l += f * b;
    const h = noiseAt(i) - l - b / q;
    b += f * h;
    return b * amp(t);
  });
};
const add = (...xs: [Float32Array, number?, number?][]) => {
  const n = Math.max(...xs.map(([x, at = 0]) => x.length + Math.floor(at * SR))),
    o = new Float32Array(n);
  for (const [x, at = 0, g = 1] of xs) {
    const k = Math.floor(at * SR);
    for (let i = 0; i < x.length; i++) o[k + i] += x[i] * g;
  }
  return o;
};
const dec =
  (k: number): Env =>
  (t) =>
    Math.exp(-t * k);
const tri = (p: number) => (2 / Math.PI) * Math.asin(Math.sin(p)),
  sq = (p: number) => Math.tanh(Math.sin(p) * 5);
const bell = (hz: number, sec: number, g = 1) =>
  add(
    [glide(sec, () => hz, dec(5 / sec))],
    [glide(sec, () => hz * 2.76, dec(9 / sec)), 0, 0.35],
    [glide(sec, () => hz * 5.4, dec(14 / sec)), 0, 0.16],
  ).map((x) => x * g * 0.5) as Float32Array;

const SOUNDS: Record<string, () => Float32Array> = {
  pop: () => glide(0.11, (t) => 320 + 1500 * t * 8, dec(32)),
  bubble: () =>
    add(
      [glide(0.09, (t) => 380 + 5200 * t, dec(28))],
      [glide(0.09, (t) => 520 + 6800 * t, dec(28)), 0.1, 0.8],
      [glide(0.08, (t) => 700 + 8000 * t, dec(30)), 0.18, 0.6],
    ),
  whoosh: () =>
    swoosh(
      0.46,
      (t) => 350 + 3600 * Math.sin((t / 0.46) * Math.PI),
      1.5,
      (t) => Math.sin((t / 0.46) * Math.PI) ** 2 * 0.85,
    ),
  swish: () =>
    swoosh(
      0.2,
      (t) => 1600 + 7500 * t * 4,
      1.8,
      (t) => Math.sin((t / 0.2) * Math.PI) * 0.6,
    ),
  boing: () => glide(0.62, (t) => 210 + 130 * Math.sin(t * 38) * Math.exp(-t * 4) + 120 * t, dec(5), tri),
  ding: () => bell(1568, 0.9, 1.1),
  thud: () =>
    add([glide(0.28, (t) => 46 + 120 * Math.exp(-t * 32), dec(12))], [swoosh(0.07, () => 500, 0.8, dec(50)), 0, 0.5]),
  click: () => swoosh(0.03, () => 3300, 2.5, dec(170)),
  typing: () =>
    add(
      ...Array.from({ length: 9 }, (_, i): [Float32Array, number, number] => [
        swoosh(0.04, () => 1900 + rnd(i, 2) * 1600, 2, dec(120)),
        i * 0.085 + rnd(i, 3) * 0.03,
        0.6 + rnd(i, 4) * 0.4,
      ]),
    ),
  slide_up: () =>
    glide(
      0.55,
      (t) => 420 * 3.1 ** (t / 0.55) + Math.sin(t * 40) * 9,
      (t) => 0.45 * Math.min(1, (0.55 - t) * 12),
    ),
  slide_down: () =>
    glide(
      0.7,
      (t) => 1250 * 0.28 ** (t / 0.7) + Math.sin(t * 40) * 9,
      (t) => 0.45 * Math.min(1, (0.7 - t) * 12),
    ),
  zap: () =>
    glide(0.28, (t) => 1900 * Math.exp(-t * 9) + 260 * Math.sin(t * 420), dec(11), sq).map(
      (x) => x * 0.4,
    ) as Float32Array,
  sparkle: () =>
    add(
      ...[0, 4, 7, 12, 16, 19].map((s, i): [Float32Array, number, number] => [
        bell(1318 * 2 ** (s / 12), 0.5),
        i * 0.055,
        0.5,
      ]),
    ),
  magic: () =>
    add(
      ...[0, 2, 4, 7, 9, 12, 14, 16, 19, 24].map((s, i): [Float32Array, number, number] => [
        bell(784 * 2 ** (s / 12), 0.7),
        i * 0.045,
        0.42,
      ]),
    ),
  drumroll: () =>
    add(
      ...Array.from({ length: 34 }, (_, i): [Float32Array, number, number] => [
        swoosh(0.07, () => 1100, 0.7, dec(45)),
        i * 0.036,
        0.2 + i * 0.018,
      ]),
      [swoosh(0.7, () => 5200, 0.7, dec(6)), 1.25, 0.8],
      [glide(0.3, (t) => 55 + 100 * Math.exp(-t * 30), dec(11)), 1.25, 0.9],
    ),
  fail: () =>
    add(
      ...[0, 1, 2, 3].map((i): [Float32Array, number, number] => [
        glide(
          i === 3 ? 0.8 : 0.28,
          (t) => [311, 294, 277, 262][i] * (1 + (i === 3 ? Math.sin(t * 34) * 0.022 : 0)),
          (t) => Math.min(1, t * 30) * Math.exp(-t * (i === 3 ? 2.2 : 3)),
          (p) => Math.tanh(2.2 * (Math.sin(p) + 0.5 * Math.sin(2 * p) + 0.25 * Math.sin(3 * p))),
        ),
        i * 0.27,
        0.3,
      ]),
    ),
  scratch: () =>
    add(
      [
        swoosh(
          0.16,
          (t) => 700 + 3800 * t * 6,
          3,
          () => 0.9,
        ),
      ],
      [swoosh(0.22, (t) => 3600 - 3000 * t * 4.4, 3, dec(5)), 0.15, 1],
    ),
  crash: () =>
    add(
      [swoosh(1.1, () => 4300, 0.6, dec(4.5)), 0, 0.8],
      [swoosh(0.4, () => 800, 0.7, dec(9)), 0, 0.8],
      [bell(2333, 0.5), 0.06, 0.25],
      [bell(1870, 0.4), 0.17, 0.2],
    ),
  tick: () =>
    add(
      [swoosh(0.025, () => 4200, 4, dec(190))],
      [swoosh(0.025, () => 3000, 4, dec(190)), 0.5],
      [swoosh(0.025, () => 4200, 4, dec(190)), 1],
    ),
  heartbeat: () =>
    add(
      ...[0, 0.24, 0.95, 1.19].map((a, i): [Float32Array, number, number] => [
        glide(0.22, (t) => 42 + 60 * Math.exp(-t * 26), dec(13)),
        a,
        i % 2 ? 0.75 : 1.1,
      ]),
    ),
  coin: () =>
    add(
      [
        glide(
          0.08,
          () => 988,
          () => 0.4,
          sq,
        ),
        0,
        0.6,
      ],
      [glide(0.42, () => 1319, dec(7), sq), 0.08, 0.32],
    ),
  alarm: () =>
    glide(
      1.1,
      (t) => (Math.floor(t * 5.5) % 2 ? 740 : 988),
      () => 0.3,
      sq,
    ),
  riser: () =>
    add(
      [
        swoosh(
          1.5,
          (t) => 300 + 5200 * (t / 1.5) ** 2,
          2.6,
          (t) => 0.6 * (t / 1.5) ** 2,
        ),
      ],
      [
        glide(
          1.5,
          (t) => 130 * 4 ** (t / 1.5),
          (t) => 0.25 * (t / 1.5) ** 1.5,
          tri,
        ),
      ],
    ),
  boom: () =>
    add(
      [glide(1.2, (t) => 34 + 90 * Math.exp(-t * 14), dec(3.6)), 0, 1.2],
      [swoosh(0.5, () => 260, 0.8, dec(9)), 0, 0.8],
    ),
  explosion: () =>
    add(
      [swoosh(1.2, (t) => 1500 * Math.exp(-t * 4) + 90, 0.6, dec(3.6)), 0, 1.4],
      [glide(0.8, (t) => 36 + 110 * Math.exp(-t * 16), dec(4.5)), 0, 1],
    ),
  footstep: () => swoosh(0.06, () => 420, 1, dec(65)),
  buzzer: () =>
    glide(
      0.55,
      () => 146,
      (t) => 0.4 * Math.min(1, (0.55 - t) * 30),
      (p) => Math.tanh(4 * Math.sin(p) + 2 * Math.sin(p * 1.01)),
    ),
  applause: () =>
    add(
      ...Array.from({ length: 110 }, (_, i): [Float32Array, number, number] => [
        swoosh(0.035, () => 1100 + rnd(i, 1) * 1500, 1.4, dec(95)),
        rnd(i, 2) * 1.7,
        0.16 + 0.3 * rnd(i, 3) * Math.sin(rnd(i, 2) * Math.PI),
      ]),
    ),
  squeak: () =>
    glide(
      0.2,
      (t) => 1350 + 900 * Math.sin(t * 24),
      (t) => 0.35 * Math.sin((t / 0.2) * Math.PI),
      tri,
    ),
  gasp: () =>
    swoosh(
      0.42,
      (t) => 900 + 2300 * t * 2.4,
      1.6,
      (t) => 0.6 * (t / 0.42) ** 1.4,
    ),
  snap: () => add([swoosh(0.05, () => 2100, 2.2, dec(90))], [glide(0.05, () => 900, dec(80)), 0, 0.4]),
  engine: () =>
    glide(
      1,
      (t) => 62 + 26 * t + Math.sin(t * 62) * 6,
      (t) => 0.4 * Math.min(1, t * 6, (1 - t) * 5),
      (p) => Math.tanh(2 * (Math.sin(p) + Math.sin(2.02 * p) * 0.6)),
    ),
};
const TARGET: Record<string, number> = {
  click: 0.5,
  footstep: 0.4,
  tick: 0.45,
  typing: 0.45,
  swish: 0.5,
  applause: 0.6,
  squeak: 0.5,
  gasp: 0.6,
};
const cache = new Map<string, Float32Array>();
export function sound(name: string): Float32Array {
  let x = cache.get(name);
  if (!x) {
    x = (SOUNDS[name] ?? SOUNDS.pop)();
    let m = 1e-6;
    for (const v of x) m = Math.max(m, Math.abs(v));
    const g = (TARGET[name] ?? 0.75) / m;
    x = x.map((v) => v * g);
    cache.set(name, x);
  }
  return x;
}
export const SOUND_NAMES = Object.keys(SOUNDS);

/** Musical voices for the score, cached per pitch. */
const notes = new Map<string, Float32Array>();
export function note(inst: string, midi: number): Float32Array {
  const key = `${inst}${midi}`;
  let x = notes.get(key);
  if (x) return x;
  const hz = 440 * 2 ** ((midi - 69) / 12);
  switch (inst) {
    case 'pluck': {
      const N = Math.round(SR / hz),
        buf = Float32Array.from({ length: N }, (_, i) => noiseAt(i + midi * 97));
      for (let k = 0; k < 2; k++) for (let i = 1; i < N; i++) buf[i] = (buf[i] + buf[i - 1]) / 2;
      let p = 0;
      x = make(0.9, () => {
        const v = buf[p],
          n = (p + 1) % N;
        buf[p] = 0.496 * (v + buf[n]);
        p = n;
        return v * 1.3;
      });
      break;
    }
    case 'marimba':
      x = add([glide(0.6, () => hz, dec(8.5))], [glide(0.2, () => hz * 3.93, dec(28)), 0, 0.3]);
      break;
    case 'keys':
      x = add(
        [glide(1.6, () => hz, dec(2.6))],
        [glide(1.6, () => hz * 2, dec(4)), 0, 0.3],
        [glide(0.8, () => hz * 3, dec(8)), 0, 0.12],
      );
      break;
    case 'bass':
      x = glide(
        0.5,
        () => hz,
        (t) => Math.exp(-t * 4.2) * Math.min(1, t * 180),
        (p) => Math.tanh(1.5 * Math.sin(p)) + 0.18 * Math.sin(2 * p),
      );
      break;
    case 'pad':
      x = make(4.2, (t) => {
        const e = Math.min(1, t / 0.9) * Math.min(1, (4.2 - t) / 1.4);
        return (
          e * 0.4 * (Math.sin(TAU * hz * t) + Math.sin(TAU * hz * 1.004 * t + 1) + 0.4 * Math.sin(TAU * hz * 2.003 * t))
        );
      });
      break;
    case 'kick':
      x = glide(0.26, (t) => 44 + 115 * Math.exp(-t * 34), dec(13));
      break;
    case 'snap':
      x = swoosh(0.12, () => 1750, 1.6, dec(34));
      break;
    case 'hat':
      x = swoosh(0.05, () => 8800, 1.2, dec(75));
      break;
    default:
      x = swoosh(
        0.09,
        () => 6200,
        1.1,
        (t) => Math.sin((t / 0.09) * Math.PI),
      ); // shaker
  }
  notes.set(key, x);
  return x;
}
