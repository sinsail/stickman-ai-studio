/** Generative score. Layers come and go with the story: thin and tense in the hook, full on the payoff. */
import { rnd } from '../animation-engine/math';
import { note } from './synth';
interface Mood {
  bpm: number;
  root: number;
  chords: number[][];
  lead: string;
  comp: string;
  swing: number;
  drums: number;
  density: number;
}
const M = [0, 4, 7],
  m = [0, 3, 7],
  on = (r: number, c: number[]) => c.map((x) => x + r);
const MOODS: Record<string, Mood> = {
  playful: {
    bpm: 112,
    root: 60,
    chords: [on(0, M), on(9, m), on(5, M), on(7, M)],
    lead: 'marimba',
    comp: 'pluck',
    swing: 0.14,
    drums: 1,
    density: 0.55,
  },
  curious: {
    bpm: 96,
    root: 57,
    chords: [on(0, m), on(5, M), on(3, M), on(7, m)],
    lead: 'pluck',
    comp: 'marimba',
    swing: 0.08,
    drums: 0.7,
    density: 0.45,
  },
  tense: {
    bpm: 104,
    root: 50,
    chords: [on(0, m), on(0, m), on(8, M), on(7, M)],
    lead: 'keys',
    comp: 'pluck',
    swing: 0,
    drums: 0.9,
    density: 0.3,
  },
  upbeat: {
    bpm: 124,
    root: 62,
    chords: [on(0, M), on(7, M), on(9, m), on(5, M)],
    lead: 'pluck',
    comp: 'keys',
    swing: 0,
    drums: 1.2,
    density: 0.6,
  },
  calm: {
    bpm: 78,
    root: 60,
    chords: [on(0, M), on(5, M), on(9, m), on(5, M)],
    lead: 'keys',
    comp: 'pad',
    swing: 0,
    drums: 0.25,
    density: 0.35,
  },
  epic: {
    bpm: 100,
    root: 50,
    chords: [on(0, m), on(8, M), on(3, M), on(10, M)],
    lead: 'keys',
    comp: 'pad',
    swing: 0,
    drums: 1.2,
    density: 0.4,
  },
  mysterious: {
    bpm: 84,
    root: 52,
    chords: [on(0, m), on(1, M), on(0, m), on(8, M)],
    lead: 'marimba',
    comp: 'pad',
    swing: 0.05,
    drums: 0.4,
    density: 0.35,
  },
};
export type Emit = (sample: Float32Array, time: number, gain: number, pan: number) => void;
export function compose(mood: string, seconds: number, energyAt: (t: number) => number, emit: Emit, seed = 1) {
  const S = MOODS[mood] ?? MOODS.playful,
    beat = 60 / S.bpm,
    bar = beat * 4,
    scale = [0, 2, 4, 7, 9],
    minor = S.chords[0][1] === 3 ? [0, 3, 5, 7, 10] : scale;
  const motif = Array.from({ length: 16 }, (_, i) =>
    rnd(i, seed) < S.density * (i % 4 === 0 ? 1.5 : i % 2 ? 0.75 : 1) ? Math.floor(rnd(i, seed + 1) * 7) : -1,
  );
  for (let b = 0; b * bar < seconds; b++) {
    const t0 = b * bar,
      e = energyAt(t0 + bar / 2),
      ch = S.chords[b % S.chords.length],
      step = (i: number) => t0 + i * beat * 0.25 + (i % 2 ? S.swing * beat * 0.25 : 0),
      fade = Math.min(1, (seconds - t0) / bar);
    const put = (inst: string, n: number, i: number, g: number, pan = 0) => {
      const t = step(i);
      if (t < seconds - 0.15) emit(note(inst, n), t, g * fade, pan);
    };
    if (S.comp === 'pad' || e < 0.35) ch.forEach((c, k) => put('pad', S.root + c, 0, 0.13, (k - 1) * 0.5));
    if (S.comp !== 'pad' && e >= 0.35)
      for (const i of [2, 6, 10, 14]) ch.forEach((c, k) => put(S.comp, S.root + c, i, 0.15, -0.35 + k * 0.1));
    for (const i of e > 0.6 ? [0, 3, 6, 8, 11, 14] : e > 0.3 ? [0, 8] : [0])
      put('bass', S.root - 24 + ch[0] + (i === 14 ? 7 : 0) + (S.root < 55 ? 12 : 0), i, 0.42);
    if (e > 0.42)
      motif.forEach((n, i) => {
        if (n < 0 || (b % 4 === 3 && i > 11) || (b % 2 && rnd(i, b + seed) < 0.3)) return;
        const o = minor[(n + (b % 4 === 2 ? 1 : 0)) % 5] + 12 * Math.floor(n / 5) + 12;
        put(S.lead, S.root + o, i, 0.2 + (i % 4 ? 0 : 0.06), 0.3);
      });
    if (e > 0.5) {
      put('kick', 0, 0, 0.5 * S.drums);
      put('kick', 0, 8, 0.45 * S.drums);
      if (e > 0.75) put('kick', 0, 11, 0.32 * S.drums);
      put('snap', 0, 4, 0.3 * S.drums, 0.1);
      put('snap', 0, 12, 0.3 * S.drums, 0.1);
    }
    if (e > 0.32)
      for (let i = 0; i < 16; i += e > 0.7 ? 2 : 4)
        put(e > 0.7 ? 'hat' : 'shaker', 0, i, (i % 4 ? 0.09 : 0.055) * S.drums, -0.25);
  }
}
