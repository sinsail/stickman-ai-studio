/** Decides which sounds play when. The director's explicit cues win; everything else that moves gets a sensible default. */
import type { ResolvedScene } from '../animation-engine/resolve';
export interface SoundCue {
  t: number;
  sound: string;
  volume: number;
  auto: boolean;
  why: string;
}
const CHAR: Record<string, [string, number, number]> = {
  jump: ['boing', 0.6, 0.2],
  surprised: ['gasp', 0.55, 0],
  shock: ['zap', 0.35, 0],
  celebrate: ['sparkle', 0.6, 0],
  facepalm: ['snap', 0.7, 0.18],
  fall: ['thud', 0.9, 0.35],
  throw: ['swish', 0.8, 0.3],
  kick: ['swish', 0.8, 0.25],
  stomp: ['thud', 0.7, 0.3],
  type: ['typing', 0.6, 0.1],
  clap: ['applause', 0.5, 0],
  run: ['swish', 0.6, 0],
  exit: ['whoosh', 0.55, 0],
  dab: ['swish', 0.6, 0],
  flex: ['squeak', 0.5, 0],
  costume: ['pop', 0.7, 0],
  sneak: ['squeak', 0.25, 0.1],
};
const PROP: Record<string, [string, number, number]> = {
  hide: ['bubble', 0.5, 0],
  transform: ['magic', 0.65, 0.05],
  grow: ['slide_up', 0.45, 0],
  shrink: ['slide_down', 0.45, 0],
  shake: ['squeak', 0.35, 0],
  spin: ['swish', 0.6, 0],
  bounce: ['boing', 0.55, 0],
  glow: ['sparkle', 0.5, 0],
  explode: ['explosion', 0.8, 0],
  cross: ['buzzer', 0.5, 0],
  check: ['ding', 0.6, 0],
  fill: ['riser', 0.3, 0],
  label: ['pop', 0.5, 0],
  drop: ['thud', 0.7, 0.4],
  highlight: ['ding', 0.45, 0],
  update: ['swish', 0.5, 0],
  count: ['coin', 0.45, 0],
};
const EMOTE: Record<string, string> = {
  '!': 'pop',
  '!!': 'zap',
  '?': 'bubble',
  idea: 'ding',
  hearts: 'sparkle',
  sparkle: 'sparkle',
  anger: 'buzzer',
  stars: 'slide_down',
  sweat: 'squeak',
  music: 'pop',
};
const TRANSITION: Record<string, string> = {
  wipe: 'whoosh',
  iris: 'slide_down',
  whip: 'whoosh',
  paper: 'swish',
  ink: 'bubble',
  stripes: 'swish',
  zoom: 'whoosh',
  doors: 'thud',
};

export function planSounds(R: ResolvedScene): SoundCue[] {
  const out: SoundCue[] = R.sfx.map((s) => ({ ...s, auto: false, why: 'director' }));
  const put = (t: number, sound: string, volume: number, why: string) =>
    out.push({ t: Math.max(0, t), sound, volume, auto: true, why });
  for (const e of R.events) {
    const table = R.chars[e.target] ? CHAR : PROP,
      d = table[e.do];
    if (e.target === 'camera') {
      if (e.do === 'punch') put(e.t, 'whoosh', 0.5, 'camera punch');
      if (e.do === 'shake') put(e.t, 'boom', 0.6, 'camera shake');
      continue;
    }
    if (d) put(e.t + d[2], d[0], d[1], `${e.target} ${e.do}`);
    if (e.do === 'emote' && EMOTE[e.text ?? '!']) put(e.t, EMOTE[e.text ?? '!'], 0.5, `${e.target} emote`);
    if (e.do === 'say') put(e.t, 'bubble', 0.35, `${e.target} says`);
    if (e.do === 'move') put(e.t, e.style === 'arc' ? 'whoosh' : 'swish', 0.5, `${e.target} moves`);
  }
  for (const [id, p] of Object.entries(R.props))
    if (p.style !== 'none' && p.appear > 0.05)
      put(
        p.appear + (p.style === 'drop' ? 0.24 : 0),
        p.style === 'drop' ? 'thud' : p.style.startsWith('slide') ? 'swish' : 'pop',
        0.6,
        `${id} appears`,
      );
  for (const [id, c] of Object.entries(R.chars))
    if (c.enter === 'drop') put(c.appear + 0.33, 'thud', 0.8, `${id} lands`);
    else if (c.enter === 'pop') put(c.appear, 'pop', 0.6, `${id} pops in`);
  for (const x of R.texts)
    if (x.t > 0.05)
      put(
        x.t,
        x.def.style === 'stamp' ? 'thud' : x.def.style === 'stat' ? 'boom' : 'pop',
        x.def.style === 'stat' ? 0.45 : 0.5,
        'text',
      );
  for (const d of R.diagrams)
    d.itemT.forEach((t, i) =>
      put(t, d.def.type === 'checklist' && d.def.items[i].value === 0 ? 'buzzer' : 'pop', 0.38, `${d.def.id} item`),
    );
  if (R.transitionOut !== 'cut')
    put(R.frames / R.fps - 0.3, TRANSITION[R.transitionOut] ?? 'whoosh', 0.55, 'transition');
  // Keep it tasteful: nothing doubled up, and automatic sounds give way to explicit ones.
  const keep: SoundCue[] = [];
  for (const c of out.sort((a, b) => Number(a.auto) - Number(b.auto) || b.volume - a.volume))
    if (!keep.some((k) => Math.abs(k.t - c.t) < (k.sound === c.sound ? 0.3 : c.auto ? 0.14 : 0.02))) keep.push(c);
  return keep.sort((a, b) => a.t - b.t);
}
