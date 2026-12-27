/** Turns a declarative scene plus a voice take into concrete tracks measured in seconds. */
import { CAST, CHARACTER_ACTIONS, type Expression } from '../core/catalog';
import {
  DIMENSIONS,
  type Action,
  type CharacterDef,
  type DiagramDef,
  type PropDef,
  type Scene,
  type Settings,
  type TextDef,
  type VoiceTake,
  type Word,
} from '../core/schema';
import { RIG_HEIGHT, type Build } from '../characters/poses';
import { estimateWords, resolveCue } from './cues';
import { clamp } from './math';

export interface Stage {
  W: number;
  H: number;
  ground: number;
  charH: number;
  propU: number;
  portrait: boolean;
}
export function stageFor(format: Settings['format']): Stage {
  const { width: W, height: H } = DIMENSIONS[format];
  return format === 'short'
    ? { W, H, ground: 1370, charH: 670, propU: 244, portrait: true }
    : { W, H, ground: 880, charH: 505, propU: 196, portrait: false };
}
export const SIZE: Record<string, number> = { tiny: 0.42, small: 0.68, medium: 1, large: 1.55, huge: 2.4 };
export const sizeOf = (s: PropDef['size']) => (typeof s === 'number' ? clamp(s, 0.2, 4) : SIZE[s]);

export type TimedAction = Action & { t: number; i: number };
export interface Seg {
  name: string;
  start: number;
  end: number;
  fromX: number;
  toX: number;
  to?: string;
  dir: number;
}
export interface CharTrack {
  def: CharacterDef;
  build: Build;
  scale: number;
  seed: number;
  segs: Seg[];
  faces: { t: number; e: string }[];
  facing: { t: number; d: 1 | -1 }[];
  gaze: { t: number; to: string }[];
  costume: { t: number; c: string }[];
  emotes: { t: number; dur: number; kind: string }[];
  bubbles: { t: number; dur: number; text: string; style: string }[];
  speech: [number, number][];
  appear: number;
  enter: CharacterDef['enter'];
}
export interface PropTrack {
  def: PropDef;
  events: TimedAction[];
  seed: number;
  appear: number;
  style: string;
  moves: {
    t: number;
    dur: number;
    fromX: number;
    fromY: number;
    toX: number;
    toY: number;
    arc: boolean;
    toId?: string;
  }[];
}
export interface DiagramTrack {
  def: DiagramDef;
  t: number;
  until: number;
  itemT: number[];
  events: TimedAction[];
}
export interface TextTrack {
  def: TextDef;
  t: number;
  until: number;
}
export interface ResolvedScene {
  scene: Scene;
  index: number;
  stage: Stage;
  settings: Settings;
  duration: number;
  frames: number;
  lead: number;
  tail: number;
  fps: number;
  words: Word[];
  chars: Record<string, CharTrack>;
  props: Record<string, PropTrack>;
  diagrams: DiagramTrack[];
  texts: TextTrack[];
  camera: TimedAction[];
  sfx: { t: number; sound: string; volume: number }[];
  events: TimedAction[];
  unmatchedCues: string[];
  transitionIn: string;
  transitionOut: string;
}
export const TRANSITION_SECONDS = 0.27;

export function resolveScene(
  scene: Scene,
  settings: Settings,
  voice: VoiceTake | undefined,
  opts: { index: number; total: number; prevTransition?: string },
): ResolvedScene {
  const stage = stageFor(settings.format);
  const est = voice ?? { ...estimateWords(scene.lines, 172 * settings.voice.speed) };
  const transitionIn = opts.index === 0 ? 'cut' : (opts.prevTransition ?? 'cut');
  const transitionOut = opts.index === opts.total - 1 ? 'cut' : scene.transition;
  const lead = opts.index === 0 ? 0.12 : transitionIn === 'cut' ? 0.06 : 0.16;
  const last = opts.index === opts.total - 1;
  const tail = scene.hold + (transitionOut === 'cut' ? 0.08 : 0.2) + (last ? 0.9 : 0);
  const duration = lead + est.duration + tail;
  const frames = Math.max(20, Math.round(duration * settings.fps));
  const words = est.words.map((w) => ({ ...w, s: w.s + lead, e: w.e + lead }));
  const tempo = settings.tempo;
  const unmatched: string[] = [];
  const at = (cue: string, fallback = 0): number => {
    const t = resolveCue(cue, words, duration);
    if (t === null) {
      unmatched.push(cue);
      return fallback;
    }
    return cue.trim().toLowerCase() === 'start' ? 0 : t;
  };

  // Unmatched cues are spread between their neighbours so the beat order survives.
  const rough = scene.timeline.map((a) => resolveCue(a.at, words, duration));
  const events: TimedAction[] = scene.timeline
    .map((a, i) => {
      let t: number | null = rough[i] ?? null;
      if (t === null) {
        unmatched.push(a.at);
        const prev =
          rough
            .slice(0, i)
            .filter((x): x is number => x !== null)
            .at(-1) ?? 0;
        const next = rough.slice(i + 1).find((x): x is number => x !== null) ?? duration;
        t = prev + (Math.max(prev, next) - prev) * 0.5;
      }
      return { ...a, i, t: a.at.trim().toLowerCase() === 'start' ? 0 : t };
    })
    .sort((a, b) => a.t - b.t || a.i - b.i);

  const chars: Record<string, CharTrack> = {};
  const xOfId = (id: string): number | null => {
    const c = scene.characters.find((q) => q.id === id);
    if (c) return c.x;
    const p = scene.props.find((q) => q.id === id);
    if (p) return p.x;
    const d = scene.diagrams.find((q) => q.id === id);
    if (d) return { left: 27, right: 72, center: 50, full: 50 }[d.area] ?? null;
    return null;
  };
  for (const def of scene.characters) {
    const cast = CAST[def.cast] ?? CAST.stix;
    const scale = (stage.charH / RIG_HEIGHT) * def.scale;
    const mine = events.filter((e) => e.target === def.id);
    const enterAt = at(def.enterAt);
    const entersByFoot = /^(walk|run)-/.test(def.enter);
    const side = def.enter.endsWith('left') ? -14 : 114;
    const t: CharTrack = {
      def,
      build: cast.build,
      scale,
      seed: (def.id.charCodeAt(0) * 7 + def.id.length * 13 + def.x) % 17,
      segs: [],
      faces: [{ t: 0, e: def.expression ?? 'happy' }],
      facing: [{ t: 0, d: def.facing === 'left' ? -1 : 1 }],
      gaze: [],
      costume: [{ t: 0, c: def.costume ?? 'none' }],
      emotes: [],
      bubbles: [],
      speech: [],
      appear: enterAt,
      enter: def.enter,
    };
    let x = def.x;
    const travel = (name: string, start: number, toX: number, dur?: number) => {
      const speed = (name === 'run' ? 82 : name === 'sneak' ? 17 : 34) * (stage.portrait ? 1.25 : 1) * tempo;
      const d = clamp(dur ?? Math.abs(toX - x) / speed, 0.3, 6);
      const dir = Math.sign(toX - x) || 1;
      t.facing.push({ t: start, d: dir as 1 | -1 });
      t.segs.push({ name, start, end: start + d, fromX: x, toX, dir });
      x = toX;
      return start + d;
    };
    if (entersByFoot) {
      const to = def.x;
      x = side;
      const end = travel(def.enter.startsWith('run') ? 'run' : 'walk', enterAt, to);
      t.facing.push({ t: end, d: def.facing === 'left' ? -1 : 1 });
    }
    // Lines spoken by this character: gesture and lip-sync without being told to.
    scene.lines.forEach((l, li) => {
      if (l.speaker !== def.id && l.speaker !== def.cast) return;
      const ws = words.filter((w) => w.line === li);
      if (!ws.length) return;
      const s = ws[0].s,
        e = ws.at(-1)!.e;
      t.speech.push([s, e]);
      if (!mine.some((m) => m.t > s - 0.4 && m.t < e && CHARACTER_ACTIONS[m.do])) {
        t.segs.push({ name: 'talk', start: Math.max(0, s - 0.1), end: e + 0.1, fromX: x, toX: x, dir: 0 });
      }
      if (l.text.length <= 64)
        t.bubbles.push({ t: s, dur: e - s + 0.45, text: l.text, style: /!$/.test(l.text) ? 'shout' : 'speech' });
    });
    mine.forEach((e, k) => {
      const spec = CHARACTER_ACTIONS[e.do];
      const nextPose = mine.slice(k + 1).find((m) => CHARACTER_ACTIONS[m.do] && m.do !== 'look');
      if (spec) {
        if (e.do === 'look') {
          t.gaze.push({ t: e.t, to: String(e.to ?? e.text ?? 'camera') });
          if (e.expression) t.faces.push({ t: e.t, e: e.expression });
          return;
        }
        if (spec.move) {
          let to =
            e.do === 'exit'
              ? e.to === 'left' || (e.to === undefined && x < 50)
                ? -18
                : 118
              : typeof e.to === 'number'
                ? e.to
                : null;
          if (to === null) {
            const n = Number(e.to);
            if (e.to !== undefined && !Number.isNaN(n)) to = n;
            else {
              const ox = xOfId(String(e.to ?? ''));
              to = ox === null ? (x < 50 ? 72 : 28) : ox + (ox > x ? -1 : 1) * (stage.portrait ? 26 : 15);
            }
          }
          const end = travel(e.do === 'exit' ? 'run' : e.do, e.t, to, e.dur ? e.dur / tempo : undefined);
          t.faces.push({ t: e.t, e: e.expression ?? spec.face });
          if (typeof e.to === 'string') {
            const ox = xOfId(e.to);
            if (ox !== null) t.facing.push({ t: end, d: ox >= to ? 1 : -1 });
          }
          return;
        }
        const natural = (e.dur ?? spec.dur ?? 0) / (spec.hold ? 1 : tempo);
        const end = spec.hold && !e.dur ? duration + 1 : e.t + natural;
        t.segs.push({
          name: e.do,
          start: e.t,
          end: Math.min(end, nextPose?.t ?? Infinity),
          fromX: x,
          toX: x,
          to: e.to !== undefined ? String(e.to) : undefined,
          dir: 0,
        });
        t.faces.push({ t: e.t, e: e.expression ?? spec.face });
        if (!spec.hold && (!nextPose || nextPose.t > e.t + natural + 0.3))
          t.faces.push({ t: e.t + natural, e: e.expression ?? restingFace(spec.face) });
        if (e.to !== undefined) {
          const ox = xOfId(String(e.to));
          if (ox !== null && Math.abs(ox - x) > 2) t.facing.push({ t: e.t, d: ox > x ? 1 : -1 });
          t.gaze.push({ t: e.t, to: String(e.to) }, { t: Math.min(end, e.t + 2.6), to: '' });
        }
        if (e.do === 'sleep')
          t.emotes.push({ t: e.t + 0.4, dur: Math.max(2, (nextPose?.t ?? duration) - e.t - 0.4), kind: 'zzz' });
        if (e.text) t.bubbles.push(bubble(e));
      } else if (e.do === 'express') t.faces.push({ t: e.t, e: e.expression ?? e.text ?? 'neutral' });
      else if (e.do === 'emote') {
        t.emotes.push({ t: e.t, dur: e.dur ?? 1.5, kind: e.text ?? '!' });
        if (e.expression) t.faces.push({ t: e.t, e: e.expression });
      } else if (e.do === 'say') {
        t.bubbles.push(bubble(e));
        if (e.expression) t.faces.push({ t: e.t, e: e.expression });
      } else if (e.do === 'costume') t.costume.push({ t: e.t, c: e.text ?? e.into ?? 'none' });
      else if (e.do === 'face') {
        const ox = xOfId(String(e.to));
        t.facing.push({ t: e.t, d: e.to === 'left' ? -1 : e.to === 'right' ? 1 : ox !== null && ox < x ? -1 : 1 });
      }
    });
    t.segs.sort((a, b) => a.start - b.start);
    for (let i = 0; i < t.segs.length - 1; i++) t.segs[i].end = Math.min(t.segs[i].end, t.segs[i + 1].start);
    for (const l of [t.faces, t.facing, t.gaze, t.costume, t.bubbles] as { t: number }[][]) l.sort((a, b) => a.t - b.t);
    // One bubble at a time per character.
    for (let i = 0; i < t.bubbles.length - 1; i++)
      t.bubbles[i].dur = Math.min(t.bubbles[i].dur, Math.max(0.3, t.bubbles[i + 1].t - t.bubbles[i].t));
    chars[def.id] = t;
  }

  const props: Record<string, PropTrack> = {};
  for (const def of scene.props) {
    const mine = events.filter((e) => e.target === def.id);
    const ap = mine.find((e) => e.do === 'appear');
    const first = mine[0];
    const appear = ap && (!first || ap === first || !def.enter) ? ap.t : def.enter ? at(def.enter) : 0;
    const style =
      ap?.style ??
      (def.enter || ap
        ? def.enterStyle === 'none'
          ? 'pop'
          : def.enterStyle
        : def.enterStyle === 'pop'
          ? 'none'
          : def.enterStyle);
    const moves: PropTrack['moves'] = [];
    let mx = def.x,
      my = def.y;
    for (const e of mine) {
      if (e.do !== 'move' && e.do !== 'drop') continue;
      const id = typeof e.to === 'string' && Number.isNaN(Number(e.to)) ? e.to : undefined;
      const toX = e.do === 'drop' ? mx : id ? (xOfId(id) ?? mx) : e.to !== undefined ? Number(e.to) : mx;
      const toY =
        e.do === 'drop'
          ? 0
          : (e.y ??
            (id && scene.characters.some((c) => c.id === id)
              ? 20
              : id
                ? (scene.props.find((q) => q.id === id)?.y ?? 0)
                : my));
      const dur = clamp((e.dur ?? 0.35 + Math.hypot(toX - mx, (toY - my) * 0.6) / 58) / tempo, 0.25, 5);
      moves.push({ t: e.t, dur, fromX: mx, fromY: my, toX, toY, arc: e.style === 'arc', toId: id });
      mx = toX;
      my = toY;
    }
    props[def.id] = { def, events: mine, seed: (def.id.length * 31 + def.x * 7) % 23, appear, style, moves };
  }

  const diagrams = scene.diagrams.map((def): DiagramTrack => {
    const t = at(def.enter);
    const until = def.until ? at(def.until, duration + 1) : duration + 1;
    const n = def.items.length;
    const span = Math.max(0.6, Math.min(duration - t - 0.5, n * 0.55));
    let prev = t;
    const itemT = def.items.map(
      (it, i) => (prev = Math.max(prev, it.at ? at(it.at, prev + 0.4) : t + 0.25 + (span * i) / Math.max(1, n))),
    );
    const hide = events.find((e) => e.target === def.id && e.do === 'hide');
    // An empty board says nothing: it arrives just before its first item, or when somebody turns to it.
    const used = events.filter((e) => e.t >= t && (e.target === def.id || e.to === def.id)).map((e) => e.t);
    return {
      def,
      t: Math.max(t, Math.min(...itemT.map((q) => q - 0.6), ...used)),
      until: Math.min(until, hide?.t ?? Infinity),
      itemT,
      events: events.filter((e) => e.target === def.id),
    };
  });
  const texts = scene.texts.map((def): TextTrack => {
    const t = at(def.at);
    const u = def.until ? at(def.until, duration + 1) : duration + 1;
    return { def, t, until: u <= t + 0.5 ? duration + 1 : u };
  });
  // Two texts never share a slot at the same moment: the later one replaces the earlier.
  texts.forEach((a) =>
    texts.forEach((b) => {
      if (a !== b && a.def.pos === b.def.pos && b.t > a.t) a.until = Math.min(a.until, b.t);
    }),
  );

  const sfx = scene.sfx.map((s) => ({ t: at(s.at), sound: s.sound, volume: s.volume }));
  return {
    scene,
    index: opts.index,
    stage,
    settings,
    duration,
    frames,
    lead,
    tail,
    fps: settings.fps,
    words,
    chars,
    props,
    diagrams,
    texts,
    events,
    sfx,
    camera: events.filter((e) => e.target === 'camera'),
    unmatchedCues: [...new Set(unmatched)],
    transitionIn,
    transitionOut,
  };
}
const restingFace = (f: Expression): string =>
  (
    ({
      shocked: 'scared',
      surprised: 'neutral',
      laughing: 'happy',
      excited: 'happy',
      crying: 'sad',
      angry: 'skeptical',
      dizzy: 'confused',
      embarrassed: 'embarrassed',
      confused: 'confused',
    }) as Record<string, string>
  )[f] ?? f;
const bubble = (e: TimedAction) => ({
  t: e.t,
  dur: e.dur ?? clamp(1.1 + (e.text ?? '').length * 0.055, 1.5, 4.5),
  text: e.text ?? '...',
  style: e.style ?? 'speech',
});

export interface VideoTimeline {
  scenes: ResolvedScene[];
  starts: number[];
  frames: number;
  seconds: number;
}
export function resolveVideo(project: {
  scenes: Scene[];
  settings: Settings;
  voices: Record<string, VoiceTake>;
}): VideoTimeline {
  const starts: number[] = [];
  let f = 0;
  const scenes = project.scenes.map((s, i) => {
    const r = resolveScene(s, project.settings, project.voices[s.id], {
      index: i,
      total: project.scenes.length,
      prevTransition: project.scenes[i - 1]?.transition,
    });
    starts.push(f);
    f += r.frames;
    return r;
  });
  return { scenes, starts, frames: f, seconds: f / project.settings.fps };
}
