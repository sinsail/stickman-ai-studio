/** Checks a directed scene against what the renderer can draw, and repairs what a person would fix without thinking. */
import {
  CAMERA_ACTIONS,
  CAST,
  CHARACTER_ACTIONS,
  CHARACTER_MODIFIERS,
  COSTUMES,
  DIAGRAM_ACTIONS,
  DIAGRAM_TYPES,
  EXPRESSIONS,
  PROP_ACTIONS,
  PROP_TYPES,
} from '../core/catalog';
import type { Scene, Settings } from '../core/schema';
import { estimateWords, resolveCue } from '../animation-engine/cues';
import { resolveScene, sizeOf, stageFor } from '../animation-engine/resolve';

const isChar = (a: string) => a in CHARACTER_ACTIONS || a in CHARACTER_MODIFIERS;
export function sceneProblems(s: Scene): string[] {
  const out: string[] = [],
    say = (m: string) => out.push(`${s.id}: ${m}`);
  const chars = new Set(s.characters.map((c) => c.id)),
    props = new Set(s.props.map((c) => c.id)),
    dias = new Set(s.diagrams.map((c) => c.id)),
    texts = new Set(s.texts.map((c) => c.id));
  for (const p of s.props)
    if (!(p.type in PROP_TYPES)) say(`prop type "${p.type}" does not exist`);
    else if (p.type === 'custom' && !p.shapes?.length) say(`custom prop "${p.id}" has no shapes`);
  for (const d of s.diagrams) if (!(d.type in DIAGRAM_TYPES)) say(`diagram type "${d.type}" does not exist`);
  for (const c of s.characters) if (!(c.cast in CAST)) say(`cast "${c.cast}" does not exist`);
  for (const a of s.timeline) {
    const ok =
      a.target === 'camera'
        ? a.do in CAMERA_ACTIONS
        : chars.has(a.target)
          ? isChar(a.do)
          : props.has(a.target)
            ? a.do in PROP_ACTIONS
            : dias.has(a.target)
              ? a.do in DIAGRAM_ACTIONS
              : texts.has(a.target)
                ? true
                : null;
    if (ok === null) say(`timeline target "${a.target}" is not defined in this scene`);
    else if (!ok) say(`"${a.do}" is not an action for "${a.target}"`);
    if (a.do === 'transform' && !(a.into && a.into in PROP_TYPES))
      say(`transform needs "into" set to a prop type (got "${a.into}")`);
  }
  const { words, duration } = estimateWords(s.lines);
  const cues = [
    ...s.timeline.map((a) => a.at),
    ...s.props.flatMap((p) => p.enter ?? []),
    ...s.texts.map((t) => t.at),
    ...s.diagrams.flatMap((d) => [d.enter, ...d.items.flatMap((i) => i.at ?? [])]),
    ...s.sfx.map((x) => x.at),
  ];
  for (const c of new Set(cues))
    if (resolveCue(c, words, duration) === null) say(`cue "${c}" is not in this scene's narration`);
  if (s.timeline.length < Math.min(4, Math.round(duration / 1.8)))
    say(`only ${s.timeline.length} beats in ${duration.toFixed(0)} seconds; add more action`);
  return out;
}

const ALIAS: Record<string, string> = {
  person: 'sign',
  word: 'token',
  words: 'token',
  paper: 'document',
  page: 'document',
  dollar: 'money',
  cash: 'money',
  data: 'datablock',
  cube: 'datablock',
  table: 'desk',
  monitor: 'computer',
  screen: 'tv',
  lightbulb: 'bulb',
  lamp: 'bulb',
  world: 'earth',
  globe: 'earth',
  speech: 'bubble',
  cloud_server: 'server',
  ai: 'robot',
  graph: 'chart',
  scroll: 'document',
  trash: 'bin',
  garbage: 'bin',
  package: 'box',
  crate: 'box',
  die: 'dice',
  tick: 'check',
  cookie: 'cake',
  sandwich: 'burger',
  pot: 'chef_pot',
};
const SAME: Record<string, string> = {
  dance_party: 'dance',
  cheer: 'celebrate',
  yell: 'angry',
  shout: 'angry',
  gasp: 'surprised',
  write: 'type',
  work: 'type',
  smile: 'nod',
  hold: 'carry',
  hop: 'jump',
  cower: 'scared',
  trip: 'fall',
  faint: 'fall',
  present: 'explain',
  gesture: 'talk',
  enter: 'idle',
  stand: 'idle',
  turn: 'face',
};

export function normalizeScene(input: Scene, settings: Settings): Scene {
  const s = structuredClone(input) as Scene,
    portrait = settings.format === 'short';
  // Everyone who speaks has to be on stage.
  for (const l of s.lines)
    if (l.speaker !== 'narrator' && !s.characters.some((c) => c.id === l.speaker || c.cast === l.speaker)) {
      if (!(l.speaker in CAST)) {
        l.speaker = 'narrator';
        continue;
      }
      const used = s.characters.map((c) => c.x),
        x = [84, 16, 60, 35].find((q) => used.every((u) => Math.abs(u - q) > 18)) ?? 90;
      s.characters.push({
        id: l.speaker,
        cast: l.speaker,
        x,
        scale: 1,
        facing: x > 50 ? 'left' : 'right',
        enter: x > 50 ? 'walk-right' : 'walk-left',
        enterAt: 'start',
        expression: undefined,
        costume: undefined,
      });
    }
  const seen = new Set(['camera']);
  for (const list of [s.characters, s.props, s.diagrams, s.texts])
    for (const q of list) {
      if (!q.id) q.id = 'x';
      while (seen.has(q.id)) q.id += '2';
      seen.add(q.id);
    }
  for (const c of s.characters) {
    if (!(c.cast in CAST)) c.cast = c.id in CAST ? c.id : 'stix';
    if (c.expression && !(EXPRESSIONS as readonly string[]).includes(c.expression)) c.expression = undefined;
    if (c.costume && !(COSTUMES as readonly string[]).includes(c.costume)) c.costume = undefined;
    c.x = Math.min(portrait ? 84 : 94, Math.max(portrait ? 16 : 6, c.x));
  }
  for (const p of s.props) {
    const t = p.type.toLowerCase().replace(/[\s-]+/g, '_');
    p.type = t in PROP_TYPES ? t : (ALIAS[t] ?? (Object.keys(PROP_TYPES).find((k) => t.split('_').includes(k)) || ''));
    if (!p.type) {
      p.label ??= t.replace(/_/g, ' ');
      p.type = 'card';
    }
    if (p.type === 'custom' && !p.shapes?.length) {
      p.type = 'card';
      p.label ??= p.id;
    }
    p.x = Math.min(96, Math.max(4, p.x));
    p.y = Math.min(88, Math.max(0, p.y));
    if (p.fill !== undefined && p.fill > 1) p.fill /= 100;
  }
  for (const d of s.diagrams)
    if (!(d.type in DIAGRAM_TYPES)) d.type = d.items.some((i) => i.value !== undefined) ? 'bars' : 'flow';
  s.diagrams = s.diagrams.filter((d) => d.items.length || ['network', 'grid'].includes(d.type));
  const kind = (id: string) =>
    id === 'camera'
      ? CAMERA_ACTIONS
      : s.characters.some((c) => c.id === id)
        ? 'char'
        : s.props.some((c) => c.id === id)
          ? PROP_ACTIONS
          : s.diagrams.some((c) => c.id === id)
            ? DIAGRAM_ACTIONS
            : null;
  s.timeline = s.timeline.filter((a) => {
    const k = kind(a.target);
    if (!k) return false;
    if (k === 'char') {
      a.do = SAME[a.do] ?? a.do;
      if (!isChar(a.do)) {
        if ((EXPRESSIONS as readonly string[]).includes(a.do)) {
          a.expression = a.do;
          a.do = 'express';
        } else return false;
      }
      if (a.expression && !(EXPRESSIONS as readonly string[]).includes(a.expression)) a.expression = undefined;
      if (a.do === 'costume' && !(COSTUMES as readonly string[]).includes(a.text ?? '')) return false;
      return true;
    }
    if (a.do === 'transform') {
      const t = (a.into ?? '').toLowerCase();
      a.into = t in PROP_TYPES ? t : ALIAS[t];
      if (!a.into) return false;
    }
    if (a.do === 'fill' && (a.amount ?? 0) > 1) a.amount = a.amount! / 100;
    return a.do in k;
  });
  layout(s, portrait);
  tiles(s, settings.format);
  if (portrait) s.hold = Math.min(s.hold, 0.7);
  return ensureMotion(s, settings);
}

/** Keep people, objects and diagrams out of each other's way. */
function layout(s: Scene, portrait: boolean) {
  const w = portrait ? 24 : 12,
    unit = portrait ? 21 : 10;
  if (portrait && s.diagrams.length) {
    for (const c of s.characters) c.scale = Math.min(c.scale, 0.72);
    for (const p of s.props)
      if (p.y > 12 && !attached(s, p.id)) {
        p.y = 0;
      }
    for (const d of s.diagrams) if (d.area === 'full' && s.characters.length + s.props.length) d.area = 'center';
  }
  if (!portrait && s.diagrams.length) {
    const people = s.characters.length + s.props.length;
    for (const d of s.diagrams) if (d.area === 'full' && people) d.area = 'center';
    const a = s.diagrams[0].area,
      [lo, hi] = a === 'right' ? [8, 38] : a === 'left' ? [63, 92] : [7, 93];
    if (a === 'right' || a === 'left') {
      const things = [
        ...s.characters.map((q) => ({ q, char: true })),
        ...s.props.filter((p) => !attached(s, p.id)).map((q) => ({ q, char: false })),
      ];
      if (things.some(({ q }) => q.x < lo - 3 || q.x > hi + 3)) {
        const xs = things.map(({ q }) => q.x),
          min = Math.min(...xs),
          max = Math.max(...xs);
        for (const { q } of things) q.x = max === min ? (lo + hi) / 2 : lo + ((q.x - min) / (max - min)) * (hi - lo);
      }
      for (const m of s.timeline)
        if (['walk', 'run', 'sneak', 'move'].includes(m.do) && m.to !== undefined && !Number.isNaN(Number(m.to)))
          m.to = Math.min(hi, Math.max(lo, Number(m.to)));
      if (s.characters.length > 1) for (const c of s.characters) c.scale = Math.min(c.scale, 0.86);
    } else
      for (const q of [...s.characters, ...s.props.filter((p) => !attached(s, p.id))])
        if (q.x > 17 && q.x < 83) q.x = q.x < 50 ? 9 : 91;
  }
  const order = [...s.characters].sort((a, b) => a.x - b.x),
    gap = w * (order.length > 3 ? 0.9 : 1.15);
  for (let i = 1; i < order.length; i++) if (order[i].x - order[i - 1].x < gap) order[i].x = order[i - 1].x + gap;
  const over = (order.at(-1)?.x ?? 0) - (portrait ? 84 : 94);
  if (over > 0) for (const c of order) c.x = Math.max(portrait ? 14 : 6, c.x - over);
  for (const p of s.props) {
    if (
      p.y > 40 ||
      p.layer === 'front' ||
      attached(s, p.id) ||
      ['desk', 'chair', 'bed', 'door', 'stairs', 'ladder', 'bridge', 'wall'].includes(p.type)
    )
      continue;
    const half = Math.min(portrait ? 20 : 14, (sizeOf(p.size) * unit * Math.min(1.9, Math.sqrt(p.count))) / 2);
    for (const c of s.characters) {
      const need = half * 0.8 + w * 0.34,
        d = p.x - c.x;
      if (Math.abs(d) < need) {
        const dir = d === 0 ? (c.x > 50 ? -1 : 1) : Math.sign(d),
          x = c.x + dir * need;
        p.x = x < 5 || x > 95 ? c.x - dir * need : x;
      }
    }
  }
}
/** Word tiles widen with their text. Line them up so neighbours never cover each other. */
function tiles(s: Scene, format: Settings['format']) {
  const st = stageFor(format),
    rows: Scene['props'][] = [];
  const width = (p: Scene['props'][number]) => {
    const longest = Math.max(
      (p.label ?? 'word').length,
      ...s.timeline
        .filter((a) => a.target === p.id && ['label', 'transform'].includes(a.do))
        .map((a) => (a.text ?? '').length),
    );
    return (Math.max(50, longest * 13 + 18) * st.propU * sizeOf(p.size)) / st.W;
  };
  for (const p of s.props)
    if (p.type === 'token' && p.count === 1 && !attached(s, p.id)) {
      const r = rows.find((q) => Math.abs(q[0].y - p.y) < 9 * sizeOf(p.size));
      if (r) r.push(p);
      else rows.push([p]);
    }
  for (const r of rows) {
    r.sort((a, b) => a.x - b.x);
    const gap = 1.6;
    let ws = r.map(width);
    const total = ws.reduce((a, b) => a + b, 0) + gap * (r.length - 1),
      k = Math.min(1, 92 / total);
    if (k < 1) {
      for (const p of r) p.size = Math.max(0.3, sizeOf(p.size) * k);
      ws = r.map(width);
    }
    const clash = r.some(
      (p, i) =>
        (i > 0 && p.x - ws[i] / 2 < r[i - 1].x + ws[i - 1] / 2 + gap) || p.x - ws[i] / 2 < 2 || p.x + ws[i] / 2 > 98,
    );
    if (!clash) continue;
    const sum = ws.reduce((a, b) => a + b, 0) + gap * (r.length - 1),
      mid = r.reduce((n, p) => n + p.x, 0) / r.length;
    let x = Math.min(97 - sum, Math.max(3, mid - sum / 2));
    r.forEach((p, i) => {
      p.x = x + ws[i] / 2;
      x += ws[i] + gap;
    });
  }
}
const attached = (s: Scene, id: string) => s.timeline.some((a) => a.target === id && a.do === 'attach');

/** No dead air: long gaps get a camera move or a gesture. */
function ensureMotion(s: Scene, settings: Settings): Scene {
  const R = resolveScene(s, settings, undefined, { index: 1, total: 3 }),
    GAP = settings.format === 'short' ? 2.8 : 3.6;
  const marks = [
    0,
    ...R.events.map((e) => e.t),
    ...Object.values(R.props).map((p) => p.appear),
    ...R.texts.map((t) => t.t),
    ...R.diagrams.flatMap((d) => d.itemT),
    ...Object.values(R.chars).flatMap((c) => c.speech.map(([a]) => a)),
    R.duration,
  ].sort((a, b) => a - b);
  const lead = s.characters[0],
    add: Scene['timeline'] = [];
  let n = s.id.charCodeAt(s.id.length - 1);
  const mk = (t: number, target: string, d: string, o: Partial<Scene['timeline'][number]> = {}) =>
    add.push({
      at: `${Math.round((t / R.duration) * 100)}%`,
      target,
      do: d,
      to: undefined,
      y: undefined,
      text: undefined,
      into: undefined,
      style: undefined,
      expression: undefined,
      amount: undefined,
      value: undefined,
      color: undefined,
      dur: undefined,
      ...o,
    });
  for (let i = 1; i < marks.length; i++) {
    const g = marks[i] - marks[i - 1];
    if (g <= GAP) continue;
    for (let t = marks[i - 1] + GAP * 0.62; t < marks[i] - 0.9; t += GAP * 0.7) {
      const busy =
        lead &&
        s.timeline.some(
          (a) =>
            a.target === lead.id &&
            ['walk', 'run', 'sneak', 'exit', 'carry', 'lift', 'push', 'pull', 'sit', 'sleep'].includes(a.do),
        );
      if (lead && !busy && n % 3) mk(t, lead.id, ['explain', 'nod', 'talk', 'think', 'shrug'][n % 5]);
      else if (n % 2)
        mk(t, 'camera', 'zoom', { to: s.diagrams[0]?.id ?? lead?.id ?? s.props[0]?.id, amount: 1.16, dur: 1.6 });
      else mk(t, 'camera', 'reset', { dur: 1.4 });
      n++;
    }
  }
  s.timeline.push(...add);
  return s;
}
