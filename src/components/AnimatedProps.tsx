import React from 'react';
import { COLORS, color } from '../core/catalog';
import type { ResolvedScene } from '../animation-engine/resolve';
import { propState, type PropState } from '../animation-engine/world';
import { clamp, ease, rnd } from '../animation-engine/math';
import { PropArtwork } from './Props';

/** Slot offsets for a group, in prop units (100 = one prop). */
export function layoutSlots(n: number, layout: string): { x: number; y: number; z: number; r: number }[] {
  if (n <= 1) return [{ x: 0, y: 0, z: 1, r: 0 }];
  if (layout === 'row') return Array.from({ length: n }, (_, i) => ({ x: (i - (n - 1) / 2) * 98, y: 0, z: 1, r: 0 }));
  if (layout === 'stack')
    return Array.from({ length: n }, (_, i) => ({
      x: (rnd(i, 3) - 0.5) * 12,
      y: -i * 70,
      z: 1,
      r: (rnd(i, 4) - 0.5) * 5,
    }));
  if (layout === 'grid') {
    const c = Math.ceil(Math.sqrt(n * 1.5));
    return Array.from({ length: n }, (_, i) => ({
      x: ((i % c) - (c - 1) / 2) * 98,
      y: -Math.floor(i / c) * 98,
      z: 1,
      r: 0,
    }));
  }
  if (layout === 'scatter')
    return Array.from({ length: n }, (_, i) => ({
      x: (rnd(i, 1) - 0.5) * 110 * Math.sqrt(n) * 1.5,
      y: -rnd(i, 2) * 90 * Math.sqrt(n),
      z: 0.75 + rnd(i, 5) * 0.4,
      r: (rnd(i, 6) - 0.5) * 34,
    }));
  const out: { x: number; y: number; z: number; r: number }[] = [];
  let base = Math.ceil((Math.sqrt(8 * n + 1) - 1) / 2),
    row = 0;
  while (out.length < n) {
    const m = Math.max(1, base - row);
    for (let i = 0; i < m && out.length < n; i++)
      out.push({
        x: (i - (m - 1) / 2) * 90 + (rnd(out.length, 7) - 0.5) * 12,
        y: -row * 76,
        z: 1,
        r: (rnd(out.length, 8) - 0.5) * 9,
      });
    row++;
    if (base - row < 1) base = row + 1;
  }
  return out;
}
const Art: React.FC<{
  s: PropState;
  type: string;
  label?: string;
  t: number;
  shapes?: import('../core/schema').Shape[];
}> = ({ s, type, label, t, shapes }) => (
  <PropArtwork type={type} color={s.color} label={label} fill={s.fill} t={t} shapes={shapes} />
);

/** How big one of a prop's copies is drawn, in stage pixels per prop unit. */
const unit = (R: ResolvedScene, s: PropState) => {
  const n = Math.max(1, s.count);
  return (R.stage.propU / 100) * s.scale * (n > 1 ? clamp(1.25 / Math.sqrt(Math.sqrt(n)), 0.45, 1) : 1);
};
/** The light around glowing props. It lies behind the characters, so it never washes out a face. */
export const PropGlow: React.FC<{ R: ResolvedScene; t: number; layer: 'back' | 'front' }> = ({ R, t, layer }) => (
  <>
    {inLayer(R, t, layer).map((id) => {
      const s = propState(R, id, t),
        k = unit(R, s);
      if (!s.visible || s.count < 1 || !s.glow) return null;
      return (
        <g key={id} transform={`translate(${s.x} ${s.y})`} opacity={s.opacity}>
          <g transform={`translate(0 ${-50 * k})`} opacity={s.glowK}>
            <circle r={78 * k} fill={color(s.glow)} opacity={0.22} />
            <circle r={60 * k} fill={color(s.glow)} opacity={0.3} />
            {Array.from({ length: 10 }, (_, i) => (
              <path
                key={i}
                transform={`rotate(${i * 36 + t * 22})`}
                d={`M0 ${-82 * k}v${-13 * k}`}
                stroke={color(s.glow)}
                strokeWidth={5 * k}
                strokeLinecap="round"
              />
            ))}
          </g>
        </g>
      );
    })}
  </>
);
export const AnimatedProp: React.FC<{ R: ResolvedScene; id: string; t: number }> = ({ R, id, t }) => {
  const p = R.props[id],
    s = propState(R, id, t);
  if (!s.visible || s.count < 1) return null;
  const n = Math.max(1, s.count),
    slots = layoutSlots(n, p.def.layout),
    many = n > 1;
  const k = unit(R, s),
    local = (t - p.appear) * R.settings.tempo;
  // Ticks and crosses sit on the corner of anything with words on it, so the words stay readable.
  const worded = !many && Boolean(s.label),
    half = s.type === 'token' ? Math.max(50, (s.label ?? '').length * 13 + 18) / 2 : 44,
    tall = s.type === 'token' ? 46 : 88;
  const mark = `translate(${worded ? half * k : 0} ${worded ? -tall * k : -48 * k}) scale(${k * (worded ? 0.5 : 0.95) * Math.max(s.cross, s.check)})`;
  const rolling = s.moving && ['truck', 'car', 'bike', 'cart'].includes(s.type);
  const airborne = s.y < R.stage.ground - 25;
  return (
    <g transform={`translate(${s.x} ${s.y})`} opacity={s.opacity}>
      {!airborne &&
        !many &&
        s.explode === 0 &&
        !['cloud', 'sun', 'moon', 'planet', 'question', 'exclaim', 'arrow', 'cross', 'check'].includes(s.type) && (
          <ellipse cx={0} cy={3} rx={46 * k * s.enterK} ry={7 * k * s.enterK} fill="#1B1B1F" opacity={0.09} />
        )}
      {s.explode > 0 ? (
        <g transform={`translate(0 ${-45 * k})`}>
          {Array.from({ length: 16 }, (_, i) => {
            const a = rnd(i, 1) * 6.28,
              d = ease.out(s.explode) * (90 + rnd(i, 2) * 130) * k;
            return (
              <rect
                key={i}
                x={-9 * k}
                y={-9 * k}
                width={18 * k}
                height={18 * k}
                rx={3 * k}
                fill={[COLORS.orange, COLORS.yellow, COLORS.red, '#fff'][i % 4]}
                stroke={COLORS.ink}
                strokeWidth={3}
                transform={`translate(${Math.cos(a) * d} ${Math.sin(a) * d + s.explode ** 2 * 120}) rotate(${s.explode * 400 * (rnd(i, 3) - 0.5)}) scale(${1 - s.explode * 0.7})`}
              />
            );
          })}
          <circle r={s.explode * 120 * k} fill="none" stroke={COLORS.yellow} strokeWidth={16 * (1 - s.explode)} />
        </g>
      ) : (
        slots.map((q, i) => {
          const d = many ? i * Math.min(0.05, 0.9 / n) : 0;
          const inn =
              many && p.style !== 'none'
                ? p.style === 'drop'
                  ? 1
                  : Math.max(0, ease.back((local - d) / 0.32, 2.2))
                : 1,
            fall = many && p.style === 'drop' ? (1 - ease.bounce((local - d) / 0.6)) * -700 : 0;
          const m = clamp(s.morph * (1 + (many ? 0.5 : 0)) - (many ? (i / n) * 0.5 : 0)),
            old = s.prevType && m < 0.45,
            flip = s.prevType ? Math.abs(Math.cos(m * Math.PI)) : 1,
            spark = s.prevType && m > 0.15 && m < 0.95;
          const jig = s.moving && !rolling ? Math.sin(t * 22 + i) * 1.6 : rolling ? Math.sin(t * 34) * 0.8 : 0;
          return (
            <g
              key={i}
              transform={`translate(${q.x * k} ${(q.y + fall) * k}) scale(${k * q.z * s.enterK * inn * s.sx * Math.max(0.05, flip)} ${k * q.z * s.enterK * inn * s.sy}) translate(0 -50) rotate(${s.rot + q.r + jig}) translate(0 50)`}
            >
              <Art
                s={s}
                type={old ? s.prevType! : s.type}
                label={old ? p.def.label : s.label}
                t={t + i * 0.13}
                shapes={p.def.shapes}
              />
              {spark && (
                <g fill={COLORS.yellow} stroke={COLORS.ink} strokeWidth={3}>
                  {[0, 1, 2, 3, 4].map((j) => {
                    const a = j * 1.26 + i,
                      r = 30 + m * 52;
                    return (
                      <path
                        key={j}
                        transform={`translate(${Math.cos(a) * r} ${-48 + Math.sin(a) * r}) scale(${Math.sin(m * Math.PI) * 0.95})`}
                        d="M0 -17Q3 -3 17 0Q3 3 0 17Q-3 3 -17 0Q-3 -3 0 -17Z"
                      />
                    );
                  })}
                </g>
              )}
            </g>
          );
        })
      )}
      {(s.cross > 0 || s.check > 0) && (
        <g transform={mark} fill="none" strokeLinecap="round" strokeLinejoin="round">
          <g stroke="#fff" strokeWidth={24}>
            <path d={s.cross ? 'M-38 -38L38 38M38 -38L-38 38' : 'M-40 4L-12 34L42 -34'} />
          </g>
          <path
            d={s.cross ? 'M-38 -38L38 38M38 -38L-38 38' : 'M-40 4L-12 34L42 -34'}
            stroke={s.cross ? COLORS.red : COLORS.green}
            strokeWidth={14}
          />
        </g>
      )}
    </g>
  );
};
/** Props in hand are always in front. */
function inLayer(R: ResolvedScene, t: number, layer: 'back' | 'front') {
  const held = (id: string) => R.props[id].events.some((e) => e.do === 'attach' && e.t <= t);
  return Object.keys(R.props).filter(
    (id) => (R.props[id].def.layer === 'front' || held(id) ? 'front' : 'back') === layer,
  );
}
export const AnimatedProps: React.FC<{ R: ResolvedScene; t: number; layer: 'back' | 'front' }> = ({ R, t, layer }) => (
  <>
    {inLayer(R, t, layer).map((id) => (
      <AnimatedProp key={id} R={R} id={id} t={t} />
    ))}
  </>
);
