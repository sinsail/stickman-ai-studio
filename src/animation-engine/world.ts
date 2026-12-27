/** "Where is everything at time t?" Pure functions, shared by the renderer, the sound planner and QC. */
import { faceOf, mixFace, pushFace, type Face } from '../characters/faces';
import { mixPose, poseOf, skeleton, STRIDE, type Pose, type Skeleton } from '../characters/poses';
import { clamp, ease, lerp, noise, rnd, type Pt } from './math';
import { sizeOf, type CharTrack, type ResolvedScene } from './resolve';

const lastAt = <T extends { t: number }>(list: T[], t: number): T | undefined => {
  let r: T | undefined;
  for (const x of list) {
    if (x.t <= t + 1e-6) r = x;
    else break;
  }
  return r;
};

export interface CharState {
  visible: boolean;
  x: number;
  y: number;
  facing: number;
  pose: Pose;
  sk: Skeleton;
  face: Face;
  scale: number;
  costume: string;
  costumeT: number;
  squash: number;
  moving: boolean;
  action: string;
}

export function charX(c: CharTrack, t: number, W: number): { x: number; seg?: CharTrack['segs'][number] } {
  let x = c.segs.find((s) => s.dir !== 0)?.fromX ?? c.def.x;
  for (const s of c.segs) {
    if (!s.dir) continue;
    if (t < s.start) break;
    if (t < s.end) {
      const k = (t - s.start) / (s.end - s.start);
      return { x: (lerp(s.fromX, s.toX, k + Math.sin(k * Math.PI * 2 - Math.PI) * 0.055) / 100) * W, seg: s };
    }
    x = s.toX;
  }
  return { x: (x / 100) * W };
}
function posture(
  R: ResolvedScene,
  c: CharTrack,
  seg: CharTrack['segs'][number] | null,
  start: number,
  t: number,
  depth: number,
): Pose {
  const tempo = R.settings.tempo,
    name = seg?.name ?? 'idle';
  const local = Math.max(0, t - start) * tempo;
  let phase = 0;
  let aim: Pt | undefined;
  if (seg && seg.dir && seg.name in STRIDE) {
    const x = charX(c, t, R.stage.W).x,
      x0 = (seg.fromX / 100) * R.stage.W;
    phase = (Math.abs(x - x0) / c.scale / STRIDE[seg.name as keyof typeof STRIDE]) * Math.PI * 2;
  }
  if (name === 'point' && seg?.to) {
    const goal = pointOf(R, seg.to, t, depth + 1),
      me = charX(c, t, R.stage.W).x,
      dir = facingAt(c, t) < 0 ? -1 : 1;
    if (goal) aim = { x: ((goal.x - me) / c.scale) * dir, y: (goal.y - (R.stage.ground - 200 * c.scale)) / c.scale };
  }
  const dur = seg ? (seg.end - seg.start) * tempo : 9;
  return poseOf(
    name,
    { t: seg ? local : t * tempo, dur: Math.min(dur, 30), phase, build: c.build, aim, seed: c.seed },
    R.settings.expressiveness,
  );
}
export function facingAt(c: CharTrack, t: number): number {
  const cur = lastAt(c.facing, t) ?? c.facing[0];
  const i = c.facing.indexOf(cur),
    prev = c.facing[i - 1];
  if (!prev || prev.d === cur.d) return cur.d;
  return lerp(prev.d, cur.d, ease.inOut((t - cur.t) / 0.16));
}
/** Mouth openness while a word is being spoken. */
export function mouthFlap(R: ResolvedScene, t: number): number {
  const w = R.words.find((q) => t >= q.s - 0.02 && t < q.e);
  return w ? 0.35 + 0.65 * Math.abs(Math.sin((t - w.s) * 17 + w.w.length)) : 0;
}
export function charState(R: ResolvedScene, id: string, t: number, depth = 0): CharState {
  const c = R.chars[id],
    { W, ground } = R.stage;
  const at = charX(c, t, W);
  const active = c.segs.findIndex((s) => t >= s.start && t < s.end);
  const seg = active >= 0 ? c.segs[active] : null;
  const prevEnd = [...c.segs].reverse().find((s) => s.end <= t);
  const start = seg?.start ?? prevEnd?.end ?? 0;
  let pose = posture(R, c, seg, start, t, depth);
  const blend = (t - start) / (0.26 / R.settings.tempo);
  if (blend < 1 && start > 0) {
    const i = seg ? active - 1 : c.segs.indexOf(prevEnd!);
    const before = i >= 0 && Math.abs(c.segs[i].end - start) < 0.02 ? c.segs[i] : null;
    pose = mixPose(
      posture(R, c, before, before?.start ?? 0, before && before.dir ? Math.min(t, before.end - 0.001) : t, depth),
      pose,
      ease.back(blend, 1.3),
    );
  }
  // Entrances that are not on foot.
  let y = ground,
    scale = c.scale,
    visible = t >= c.appear - 1e-6 || c.enter === 'none',
    squash = 1;
  const k = (t - c.appear) * R.settings.tempo;
  if (visible && c.enter === 'drop') {
    y = lerp(-c.scale * 340, ground, ease.in(k / 0.34) ** 0.7);
    if (k > 0.34) squash = 1 - 0.28 * Math.exp(-(k - 0.34) * 9) * Math.cos((k - 0.34) * 24);
  }
  if (visible && c.enter === 'pop') scale *= Math.max(0.001, ease.back(k / 0.36));
  if (visible && c.enter === 'rise') y = lerp(ground + c.scale * 340, ground, ease.back(k / 0.5, 1.1));
  if (c.enter === 'none') visible = true;

  const cur = lastAt(c.faces, t)!,
    i = c.faces.indexOf(cur),
    prev = c.faces[i - 1];
  let face = pushFace(faceOf(cur.e), R.settings.expressiveness);
  if (prev && t - cur.t < 0.16)
    face = mixFace(pushFace(faceOf(prev.e), R.settings.expressiveness), face, ease.inOut((t - cur.t) / 0.16));
  const facing = facingAt(c, t);
  // Gaze
  const g = lastAt(c.gaze, t);
  let gx = Math.sign(facing) * 3.4 + noise(t * 0.7, c.seed) * 1.8,
    gy = noise(t * 0.6, c.seed + 5) * 1.4;
  if (g?.to && g.to !== 'camera') {
    const dirs: Record<string, Pt> = {
      up: { x: 0, y: -6 },
      down: { x: 0, y: 6 },
      left: { x: -6, y: 0 },
      right: { x: 6, y: 0 },
    };
    if (dirs[g.to]) ({ x: gx, y: gy } = dirs[g.to]);
    else if (depth < 2) {
      const q = pointOf(R, g.to, t, depth + 1);
      if (q) {
        const dx = q.x - at.x,
          dy = q.y - (ground - 270 * c.scale),
          l = Math.hypot(dx, dy) || 1;
        gx = (dx / l) * 6;
        gy = (dy / l) * 5;
      }
    }
  } else if (g?.to === 'camera') {
    gx = 0;
    gy = 0;
  }
  face.lookX += gx;
  face.lookY += gy;
  // Blink
  const slot = Math.floor(t / 2.7 + c.seed * 0.37),
    when = rnd(slot, c.seed) * 2.2,
    bt = ((t / 2.7 + c.seed * 0.37) % 1) * 2.7 - when;
  if (bt > 0 && bt < 0.15) face.lid = Math.max(face.lid, Math.sin((bt / 0.15) * Math.PI));
  // Lip sync: this character's own lines, or narration while presenting.
  const own = c.speech.some(([s, e]) => t >= s && t <= e);
  const presents =
    !c.speech.length &&
    c.def.cast === 'stix' &&
    (seg?.name === 'talk' || seg?.name === 'explain') &&
    Object.values(R.chars).every((o) => !o.speech.length);
  if (own || presents) {
    const m = mouthFlap(R, t);
    face.mouthOpen = Math.max(face.mouthOpen * 0.4, m * 17);
    if (m) face.mouthW *= 0.92;
  }
  const cos = lastAt(c.costume, t)!;
  return {
    visible,
    x: at.x,
    y,
    facing,
    pose,
    sk: skeleton(pose, c.build),
    face,
    scale,
    costume: cos.c,
    costumeT: cos.t === 0 ? 99 : t - cos.t,
    squash: squash * pose.squash,
    moving: Boolean(at.seg),
    action: seg?.name ?? 'idle',
  };
}
/** Stage position of a joint. */
export function jointPos(s: CharState, j: 'head' | 'haR' | 'haL' | 'chest'): Pt {
  const p = s.sk[j],
    r = (s.pose.rot * Math.PI) / 180,
    sy = 2 - s.squash;
  const x = p.x * sy,
    y = p.y * s.squash;
  return {
    x: s.x + (x * Math.cos(r) - y * Math.sin(r)) * s.scale * s.facing,
    y: s.y + (x * Math.sin(r) + y * Math.cos(r)) * s.scale,
  };
}

export interface PropState {
  visible: boolean;
  x: number;
  y: number;
  scale: number;
  rot: number;
  opacity: number;
  type: string;
  prevType?: string;
  morph: number;
  color?: string;
  label?: string;
  glow?: string;
  glowK: number;
  fill?: number;
  count: number;
  explode: number;
  cross: number;
  check: number;
  enterK: number;
  sx: number;
  sy: number;
  moving: boolean;
}
export function propState(R: ResolvedScene, id: string, t: number, depth = 0): PropState {
  const p = R.props[id],
    { W, ground } = R.stage,
    d = p.def,
    tempo = R.settings.tempo;
  const yOf = (v: number) => ground - (v / 100) * ground;
  const s: PropState = {
    visible: t >= p.appear - 1e-6,
    x: (d.x / 100) * W,
    y: yOf(d.y),
    scale: sizeOf(d.size),
    rot: 0,
    opacity: 1,
    type: d.type,
    morph: 1,
    color: d.color,
    label: d.label,
    glowK: 0,
    fill: d.fill,
    count: d.count,
    explode: 0,
    cross: 0,
    check: 0,
    enterK: 1,
    sx: 1,
    sy: 1,
    moving: false,
  };
  const k = (t - p.appear) * tempo;
  if (p.style !== 'none' && s.visible) {
    if (p.style === 'pop') s.enterK = ease.back(k / 0.38, 2.4);
    if (p.style === 'fade') s.opacity = clamp(k / 0.4);
    if (p.style === 'rise') {
      s.y += (1 - ease.back(k / 0.5, 1.2)) * 320;
      s.opacity = clamp(k / 0.15);
    }
    if (p.style === 'slide-left') s.x += (ease.out(k / 0.55) - 1) * W * 0.7;
    if (p.style === 'slide-right') s.x += (1 - ease.out(k / 0.55)) * W * 0.7;
    if (p.style === 'drop') {
      const b = ease.bounce(k / 0.65);
      s.y -= (1 - b) * ground;
      if (k > 0.24) {
        const q = Math.exp(-(k - 0.24) * 8) * Math.cos((k - 0.24) * 22) * 0.2;
        s.sy = 1 - q;
        s.sx = 1 + q;
      }
    }
  }
  for (const m of p.moves) {
    if (t < m.t) break;
    const q = clamp((t - m.t) / m.dur),
      e = ease.inOut(q);
    let tx = (m.toX / 100) * W,
      ty = yOf(m.toY);
    if (m.toId && R.chars[m.toId] && depth < 2) {
      const h = jointPos(charState(R, m.toId, t, depth + 1), 'chest');
      tx = h.x;
      ty = h.y + 40;
    }
    s.x = lerp((m.fromX / 100) * W, tx, e);
    s.y = lerp(yOf(m.fromY), ty, e);
    if (m.arc) {
      s.y -= Math.sin(q * Math.PI) * ground * 0.32;
      s.rot += e * 360;
    }
    s.moving = q < 1;
  }
  for (const e of p.events) {
    const u = (t - e.t) * tempo;
    if (u < 0) continue;
    const q = (n: number) => clamp(u / (e.dur ?? n));
    switch (e.do) {
      case 'hide':
        s.enterK *= 1 - ease.in(q(0.22));
        if (u > 0.23) s.visible = false;
        break;
      case 'grow':
      case 'shrink':
        s.scale *= lerp(1, clamp(e.amount ?? (e.do === 'grow' ? 1.6 : 0.5), 0.1, 4), ease.back(q(0.5)));
        break;
      case 'shake':
        if (q(0.9) < 1) {
          s.rot += Math.sin(u * 52) * 6 * (1 - q(0.9));
          s.x += Math.sin(u * 61) * 9 * (1 - q(0.9));
        }
        break;
      case 'spin':
        s.rot += 360 * (e.amount ?? 1) * ease.inOut(q(0.9));
        break;
      case 'bounce':
        if (q(1.1) < 1) {
          const b = Math.abs(Math.sin(u * 8.5)) * (1 - q(1.1));
          s.y -= b * 95;
          s.sy *= 0.93 + b * 0.12;
        }
        break;
      case 'wobble':
        s.rot += Math.sin(u * 6.5) * 6 * clamp(u / 0.3);
        break;
      case 'float':
        s.y -= (Math.sin(u * 2.4) * 13 + 15) * clamp(u / 0.4);
        break;
      case 'pulse':
        s.scale *= 1 + Math.max(0, Math.sin(u * 7.5)) * 0.11;
        break;
      case 'glow':
        s.glow = e.color ?? 'yellow';
        s.glowK = clamp(u / 0.35) * (0.82 + 0.18 * Math.sin(u * 5));
        break;
      case 'explode':
        s.explode = clamp(u / 0.7);
        if (u > 0.7) s.visible = false;
        break;
      case 'transform':
        s.prevType = s.type;
        s.type = e.into ?? s.type;
        s.morph = clamp(u / 0.62);
        if (e.text !== undefined) s.label = e.text;
        else if (s.prevType !== s.type) s.label = undefined;
        if (e.color) s.color = e.color;
        break;
      case 'fill':
        s.fill = lerp(s.fill ?? 0, clamp(e.amount ?? 1), ease.inOut(q(1)));
        break;
      case 'count':
        s.count = Math.round(lerp(s.count, clamp(e.amount ?? 1, 0, 60), ease.out(q(0.9))));
        break;
      case 'label':
        s.label = e.text;
        if (u < 0.3) s.scale *= 1 + Math.sin((u / 0.3) * Math.PI) * 0.13;
        break;
      case 'cross':
        s.cross = ease.back(q(0.3));
        s.check = 0;
        break;
      case 'check':
        s.check = ease.back(q(0.3));
        s.cross = 0;
        break;
      case 'attach': {
        const cid = String(e.to ?? '');
        const until = p.events.find((x) => x.t > e.t && (x.do === 'drop' || x.do === 'move'))?.t ?? Infinity;
        if (R.chars[cid] && t < until && depth < 2) {
          const st = charState(R, cid, t, depth + 1),
            overhead = st.action === 'lift';
          const h = jointPos(st, 'haR'),
            h2 = jointPos(st, 'haL'),
            a = ease.inOut(clamp(u / 0.22));
          s.x = lerp(s.x, overhead ? (h.x + h2.x) / 2 : h.x, a);
          s.y = lerp(
            s.y,
            overhead ? jointPos(st, 'head').y - st.sk.headR * st.scale - 4 : h.y + R.stage.propU * s.scale * 0.4,
            a,
          );
        }
        break;
      }
    }
  }
  return s;
}
/** The interesting point of any object: heads for people, centres for things. */
export function pointOf(R: ResolvedScene, id: string, t: number, depth = 0): Pt | null {
  if (depth > 3) return null;
  if (R.chars[id]) {
    const c = R.chars[id];
    return depth > 1
      ? { x: charX(c, t, R.stage.W).x, y: R.stage.ground - 250 * c.scale }
      : jointPos(charState(R, id, t, depth), 'head');
  }
  if (R.props[id]) {
    const s = propState(R, id, t, depth);
    return { x: s.x, y: s.y - R.stage.propU * s.scale * 0.5 };
  }
  const d = R.diagrams.find((q) => q.def.id === id);
  if (d) {
    const a = diagramArea(R, d.def.area);
    return { x: a.x + a.w / 2, y: a.y + a.h / 2 };
  }
  const tx = R.texts.find((q) => q.def.id === id);
  if (tx)
    return {
      x: R.stage.W * (tx.def.pos.endsWith('left') ? 0.22 : tx.def.pos.endsWith('right') ? 0.78 : 0.5),
      y: R.stage.H * 0.12,
    };
  const n = Number(id);
  return id !== '' && !Number.isNaN(n) ? { x: (n / 100) * R.stage.W, y: R.stage.ground - R.stage.charH * 0.6 } : null;
}
export function diagramArea(R: Pick<ResolvedScene, 'stage' | 'texts'>, area: string) {
  const { W, H, portrait } = R.stage;
  const hasTop = R.texts.some((t) => t.def.pos.startsWith('top') || t.def.pos === 'top');
  if (portrait) {
    const y = hasTop ? 430 : 250;
    return { x: 60, y, w: W - 120, h: (area === 'full' ? 1330 : 850) - y };
  }
  const y = hasTop ? 200 : 90,
    h = (area === 'full' ? H - 210 : 800) - y;
  if (area === 'left') return { x: 70, y, w: W * 0.52, h };
  if (area === 'right') return { x: W * 0.48 - 70, y, w: W * 0.52, h };
  if (area === 'full') return { x: 130, y, w: W - 260, h };
  return { x: W * 0.2, y, w: W * 0.6, h };
}

export interface Cam {
  cx: number;
  cy: number;
  z: number;
  sx: number;
  sy: number;
  rot: number;
}
type Framing = { cx: number; cy: number; z: number };
const framings = new WeakMap<ResolvedScene, Map<number, Framing>>();
/**
 * A zoom aims at one thing and can slice the face of whoever stands next to it. This looks for a framing close to the
 * planned one, a little to the side or slightly wider, in which every head is either fully in the picture or fully out.
 */
function faceSafe(R: ResolvedScene, n: number, from: number, plan: Framing, target?: string): Framing {
  let known = framings.get(R);
  if (!known) framings.set(R, (known = new Map()));
  const done = known.get(n);
  if (done) return done;
  const { W, H } = R.stage,
    until = Math.min(R.duration, R.camera.slice(n + 1).find((e) => e.do !== 'shake')?.t ?? R.duration),
    heads = Object.keys(R.chars).flatMap((id) =>
      [0, 0.5, 1].flatMap((k) => {
        const s = charState(R, id, from + Math.max(0, until - from) * k);
        if (!s.visible) return [];
        const h = jointPos(s, 'head'),
          r = s.sk.headR * s.scale;
        return [{ x: h.x, top: h.y - r * 1.75, bottom: h.y + r * 1.1, r: r * 1.15, main: id === target }];
      }),
    );
  const cost = (c: Framing) => {
    const hw = W / 2 / (c.z * 1.032),
      hh = H / 2 / (c.z * 1.032),
      cx = clamp(c.cx, hw, W - hw),
      cy = clamp(c.cy, hh, H - hh);
    let cut = 0;
    for (const h of heads) {
      const across = clamp((Math.min(h.x + h.r, cx + hw) - Math.max(h.x - h.r, cx - hw)) / (2 * h.r)),
        down = clamp((Math.min(h.bottom, cy + hh) - Math.max(h.top, cy - hh)) / (h.bottom - h.top));
      // Beside the picture is fine. Half a face is not, and neither is a body whose head is above the edge.
      cut += h.main ? (1 - across * down) * 4 : Math.min(across, 1 - across) * 2 + across * (1 - down) * 1.6;
    }
    return (
      (cut / 3) * 2 +
      Math.hypot((cx - plan.cx) * plan.z, ((cy - plan.cy) * plan.z * W) / H) / W +
      ((plan.z - c.z) / Math.max(0.2, plan.z - 1)) * 0.55
    );
  };
  let best = plan,
    least = cost(plan);
  if (heads.length)
    for (let z = 0; z <= 5; z++)
      for (let x = -4; x <= 4; x++)
        for (let y = -4; y <= 4; y++) {
          const zoom = lerp(plan.z, 1 + (plan.z - 1) * 0.25, z / 5),
            c = { cx: plan.cx + ((x / 4) * 0.24 * W) / zoom, cy: plan.cy + ((y / 4) * 0.24 * H) / zoom, z: zoom },
            q = cost(c);
          if (q < least - 1e-6) {
            least = q;
            best = c;
          }
        }
  known.set(n, best);
  return best;
}
export function cameraAt(R: ResolvedScene, t: number): Cam {
  const { W, H } = R.stage;
  const home = { cx: W / 2, cy: H / 2, z: 1 };
  let c = { ...home },
    sx = 0,
    sy = 0,
    rot = 0;
  for (const [n, e] of R.camera.entries()) {
    if (e.t > t) break;
    const u = t - e.t,
      instant = e.t < 0.05 && e.do !== 'reset' && e.do !== 'shake' && e.do !== 'punch';
    if (e.do === 'shake') {
      const k = Math.exp(-u * 5) * (e.amount ?? 1);
      sx += Math.sin(u * 71) * 24 * k;
      sy += Math.cos(u * 63) * 18 * k;
      rot += Math.sin(u * 55) * 0.8 * k;
      continue;
    }
    const dur = e.do === 'punch' ? 0.14 : (e.dur ?? 0.85) / R.settings.tempo,
      q = instant ? 1 : e.do === 'punch' ? ease.out(u / dur) : ease.inOut(u / dur);
    let goal = { ...home };
    if (e.do !== 'reset') {
      const at = e.to !== undefined ? pointOf(R, String(e.to), e.do === 'follow' ? t : Math.min(t, e.t + dur)) : null;
      const z = clamp(
        e.amount && e.amount > 1
          ? e.amount
          : e.do === 'pan' || e.do === 'follow'
            ? 1.25
            : e.do === 'punch'
              ? 1.7
              : 1.45,
        1,
        R.stage.portrait ? 1.9 : 2.4,
      );
      const isChar = e.to !== undefined && R.chars[String(e.to)];
      goal = { cx: at?.x ?? c.cx, cy: (at?.y ?? c.cy) + (isChar ? R.stage.charH * 0.2 : 0), z };
      if (e.do !== 'follow') {
        const end = e.to !== undefined ? pointOf(R, String(e.to), e.t + dur) : null;
        // Planned for where things are once the move has ended, so the framing does not change on the way.
        const plan = end ? { cx: end.x, cy: end.y + (isChar ? R.stage.charH * 0.2 : 0), z } : goal;
        const safe = faceSafe(R, n, e.t + dur, plan, isChar ? String(e.to) : undefined);
        goal = { cx: goal.cx + safe.cx - plan.cx, cy: goal.cy + safe.cy - plan.cy, z: safe.z };
      }
    }
    c = { cx: lerp(c.cx, goal.cx, q), cy: lerp(c.cy, goal.cy, q), z: lerp(c.z, goal.z, q) };
  }
  c.z *= 1.004 + 0.028 * (t / R.duration); // always a breath of motion
  const hw = W / 2 / c.z,
    hh = H / 2 / c.z;
  return { cx: clamp(c.cx, hw, W - hw), cy: clamp(c.cy, hh, H - hh), z: c.z, sx, sy, rot };
}
export const project = (R: ResolvedScene, cam: Cam, p: Pt): Pt => ({
  x: (p.x - cam.cx) * cam.z + R.stage.W / 2 + cam.sx,
  y: (p.y - cam.cy) * cam.z + R.stage.H / 2 + cam.sy,
});
