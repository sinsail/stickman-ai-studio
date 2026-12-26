import type { Expression } from '../core/catalog';

/** Every face is the same set of numbers, so any expression can tween into any other. */
export interface Face {
  eyeW: number;
  eyeH: number;
  pupil: number;
  lookX: number;
  lookY: number;
  lid: number;
  browY: number;
  browTilt: number;
  browSkew: number;
  mouthW: number;
  mouthCurve: number;
  mouthOpen: number;
  mouthX: number;
  blush: number;
  tears: number;
  sweat: number;
  spiral: number;
  heart: number;
  teeth: number;
}
const base: Face = {
  eyeW: 9,
  eyeH: 13,
  pupil: 5.2,
  lookX: 0,
  lookY: 0,
  lid: 0,
  browY: 0,
  browTilt: 0,
  browSkew: 0,
  mouthW: 15,
  mouthCurve: 5,
  mouthOpen: 0,
  mouthX: 0,
  blush: 0,
  tears: 0,
  sweat: 0,
  spiral: 0,
  heart: 0,
  teeth: 0,
};
const f = (o: Partial<Face>): Face => ({ ...base, ...o });
export const FACES: Record<Expression, Face> = {
  neutral: f({ mouthCurve: 4 }),
  happy: f({ mouthCurve: 10, mouthW: 18, browY: 3 }),
  excited: f({ eyeW: 11, eyeH: 16, pupil: 6.5, mouthCurve: 11, mouthW: 19, mouthOpen: 13, browY: 9, teeth: 1 }),
  surprised: f({ eyeW: 12, eyeH: 17, pupil: 4.4, mouthW: 9, mouthCurve: 0, mouthOpen: 16, browY: 13 }),
  shocked: f({
    eyeW: 14.5,
    eyeH: 19,
    pupil: 2.6,
    mouthW: 13,
    mouthCurve: -3,
    mouthOpen: 27,
    browY: 17,
    browTilt: -8,
    sweat: 1,
  }),
  confused: f({ eyeW: 10, mouthW: 12, mouthCurve: -3, mouthX: 3, browY: 5, browSkew: 9, browTilt: -6, lookY: -2 }),
  thinking: f({ lid: 0.18, lookX: 3, lookY: -5, mouthW: 9, mouthCurve: -1, mouthX: 4, browY: 4, browSkew: 7 }),
  sad: f({ lid: 0.15, lookY: 4, mouthCurve: -8, mouthW: 14, browTilt: -17, browY: 3 }),
  crying: f({ lid: 0.72, mouthCurve: -9, mouthW: 18, mouthOpen: 13, browTilt: -19, browY: 4, tears: 1 }),
  angry: f({ lid: 0.18, pupil: 4.2, mouthCurve: -7, mouthW: 17, mouthOpen: 5, browTilt: 22, browY: -5, teeth: 1 }),
  scared: f({
    eyeW: 13,
    eyeH: 17,
    pupil: 3,
    mouthW: 17,
    mouthCurve: -5,
    mouthOpen: 7,
    browTilt: -16,
    browY: 10,
    sweat: 1,
    teeth: 1,
  }),
  smug: f({ lid: 0.45, lookX: 4, mouthCurve: 7, mouthW: 15, mouthX: 5, browSkew: 8, browY: 1 }),
  laughing: f({ lid: 1, mouthCurve: 13, mouthW: 22, mouthOpen: 20, browY: 8, blush: 0.6, teeth: 1 }),
  bored: f({ lid: 0.52, lookY: 3, mouthCurve: -1, mouthW: 14, browY: -3 }),
  sleepy: f({ lid: 0.96, mouthCurve: 1, mouthW: 8, mouthOpen: 5, browY: -1 }),
  determined: f({ lid: 0.14, mouthCurve: 2, mouthW: 15, browTilt: 14, browY: -3 }),
  love: f({ heart: 1, mouthCurve: 12, mouthW: 18, mouthOpen: 7, browY: 7, blush: 1 }),
  dizzy: f({ spiral: 1, mouthCurve: -3, mouthW: 15, mouthOpen: 6, browTilt: -8 }),
  skeptical: f({ lid: 0.34, lookX: 3, mouthCurve: -4, mouthW: 13, mouthX: 3, browSkew: 13, browY: 1 }),
  embarrassed: f({
    lid: 0.28,
    lookX: -4,
    lookY: 4,
    mouthCurve: -3,
    mouthW: 17,
    mouthOpen: 3,
    browTilt: -12,
    blush: 1,
    sweat: 1,
    teeth: 1,
  }),
};
export const faceOf = (e?: string): Face => FACES[(e ?? 'neutral') as Expression] ?? FACES.neutral;
export function mixFace(a: Face, b: Face, t: number): Face {
  const out = {} as Face;
  for (const k of Object.keys(a) as (keyof Face)[]) out[k] = a[k] + (b[k] - a[k]) * t;
  return out;
}
/** expressiveness > 1 pushes a face further from neutral. */
export function pushFace(face: Face, k: number): Face {
  const out = mixFace(base, face, k);
  out.lid = Math.min(1, Math.max(0, out.lid));
  out.pupil = Math.max(1.8, out.pupil);
  out.mouthOpen = Math.max(0, out.mouthOpen);
  for (const key of ['blush', 'tears', 'sweat', 'spiral', 'heart', 'teeth'] as const)
    out[key] = Math.min(1, Math.max(0, face[key]));
  return out;
}
