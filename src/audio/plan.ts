/** Decides which sounds play when. The director's explicit cues win; everything else that moves gets a sensible default. */
import type { ResolvedScene } from '../animation-engine/resolve';
export interface SoundCue {
  t: number;
  sound: string;
  volume: number;
  auto: boolean;
  why: string;
}
/**
 * Only the moments a viewer would expect to hear. Small movements, gestures, speech bubbles and words appearing are
 * silent on purpose: a noise for each of them is tiring, and it competes with the narrator.
 * Each entry is the sound, how loud, and how long after the movement starts.
 */
const CHAR: Record<string, [string, number, number]> = {
  jump: ['boing', 0.4, 0.2],
  celebrate: ['sparkle', 0.4, 0],
  fall: ['thud', 0.7, 0.35],
  stomp: ['thud', 0.5, 0.3],
  clap: ['applause', 0.4, 0],
};
const PROP: Record<string, [string, number, number]> = {
  transform: ['magic', 0.5, 0.05],
  explode: ['explosion', 0.7, 0],
  cross: ['buzzer', 0.4, 0],
  check: ['ding', 0.5, 0],
  drop: ['thud', 0.6, 0.4],
};
const TRANSITION: Record<string, string> = {
  wipe: 'whoosh',
  whip: 'whoosh',
  paper: 'swish',
  stripes: 'swish',
  zoom: 'whoosh',
  doors: 'thud',
};
/** Seconds of quiet between two sounds. The director's own cues may come closer together than the automatic ones. */
const APART = { auto: 3, director: 1.5 };

export function planSounds(R: ResolvedScene): SoundCue[] {
  const out: SoundCue[] = R.sfx.map((s) => ({ ...s, volume: s.volume * 0.65, auto: false, why: 'director' }));
  const put = (t: number, sound: string, volume: number, why: string) =>
    out.push({ t: Math.max(0, t), sound, volume, auto: true, why });
  for (const e of R.events) {
    if (e.target === 'camera') {
      if (e.do === 'shake') put(e.t, 'boom', 0.5, 'camera shake');
      continue;
    }
    const d = (R.chars[e.target] ? CHAR : PROP)[e.do];
    if (d) put(e.t + d[2], d[0], d[1], `${e.target} ${e.do}`);
    if (e.do === 'emote' && e.text === 'idea') put(e.t, 'ding', 0.45, `${e.target} has an idea`);
  }
  for (const [id, p] of Object.entries(R.props))
    if (p.style === 'drop' && p.appear > 0.05) put(p.appear + 0.24, 'thud', 0.5, `${id} lands`);
  for (const [id, c] of Object.entries(R.chars))
    if (c.enter === 'drop') put(c.appear + 0.33, 'thud', 0.6, `${id} lands`);
  for (const x of R.texts)
    if (x.t > 0.05 && ['stamp', 'stat'].includes(x.def.style))
      put(x.t, x.def.style === 'stamp' ? 'thud' : 'boom', 0.4, 'text');
  if (TRANSITION[R.transitionOut]) put(R.frames / R.fps - 0.3, TRANSITION[R.transitionOut], 0.3, 'transition');
  // The director's cues are placed first, then the strongest automatic ones wherever it is still quiet.
  const keep: SoundCue[] = [];
  for (const c of out.sort((a, b) => Number(a.auto) - Number(b.auto) || b.volume - a.volume))
    if (!keep.some((k) => Math.abs(k.t - c.t) < (c.auto ? APART.auto : APART.director))) keep.push(c);
  return keep.sort((a, b) => a.t - b.t);
}
