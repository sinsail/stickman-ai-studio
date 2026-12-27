/** Animated diagrams. Items reveal exactly when the narration mentions them. */
import React from 'react';
import { COLORS, color } from '../core/catalog';
import type { DiagramTrack } from '../animation-engine/resolve';
import { clamp, ease } from '../animation-engine/math';
import { PropArtwork, drawable } from './Props';
import { DISPLAY, HAND } from './theme';

const I = COLORS.ink;
const PAL = [
  COLORS.blue,
  COLORS.orange,
  COLORS.green,
  COLORS.purple,
  COLORS.yellow,
  COLORS.pink,
  COLORS.teal,
  COLORS.red,
];
interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
interface Item {
  label: string;
  value?: number;
  note?: string;
  icon?: string;
  c: string;
  k: number;
  hot: number;
  at: number;
}
interface Ctx {
  b: Box;
  items: Item[];
  t: number;
  f: number;
  unit: string;
  portrait: boolean;
}

const wrap = (s: string, max: number) => {
  const out: string[] = [];
  let cur = '';
  for (const w of s.split(' ')) {
    if (cur && (cur + ' ' + w).length > max) {
      out.push(cur);
      cur = w;
    } else cur = cur ? `${cur} ${w}` : w;
  }
  if (cur) out.push(cur);
  return out;
};
export const T: React.FC<{
  s: string;
  x: number;
  y: number;
  w: number;
  size: number;
  fill?: string;
  font?: string;
  anchor?: 'middle' | 'start' | 'end';
  halo?: boolean;
  maxLines?: number;
}> = ({ s, x, y, w, size, fill = I, font = DISPLAY, anchor = 'middle', halo, maxLines = 2 }) => {
  if (!s) return null;
  const ratio = font === HAND ? 0.44 : 0.45;
  let fs = size,
    lines = wrap(s, Math.max(3, Math.floor(w / (fs * ratio))));
  while ((lines.length > maxLines || Math.max(...lines.map((l) => l.length)) * fs * ratio > w) && fs > 15) {
    fs *= 0.92;
    lines = wrap(s, Math.max(3, Math.floor(w / (fs * ratio))));
  }
  return (
    <text
      textAnchor={anchor}
      fontFamily={font}
      fontWeight={font === HAND ? 400 : 900}
      fontSize={fs}
      fill={fill}
      {...(halo
        ? { stroke: '#fff', strokeWidth: fs * 0.22, paintOrder: 'stroke', strokeLinejoin: 'round' }
        : { stroke: 'none' })}
    >
      {lines.map((l, i) => (
        <tspan key={i} x={x} y={y + (i - (lines.length - 1) / 2) * fs * 1.02 + fs * 0.34}>
          {l}
        </tspan>
      ))}
    </text>
  );
};
const Pop: React.FC<{ x: number; y: number; k: number; hot?: number; children: React.ReactNode }> = ({
  x,
  y,
  k,
  hot = 0,
  children,
}) => <g transform={`translate(${x} ${y}) scale(${Math.max(0.001, ease.back(k)) * (1 + hot * 0.12)})`}>{children}</g>;
const fmt = (v: number) =>
  Math.abs(v) >= 1e9
    ? `${+(v / 1e9).toFixed(1)}B`
    : Math.abs(v) >= 1e6
      ? `${+(v / 1e6).toFixed(1)}M`
      : Math.abs(v) >= 10000
        ? Math.round(v).toLocaleString('en-US')
        : Number.isInteger(v)
          ? String(v)
          : v.toFixed(1);
/** "30%" and "3x", but "30 min". */
const suffix = (unit: string) => (/^[a-z]{2}/i.test(unit) ? ` ${unit}` : unit);
const count = (target: number, k: number) => fmt(Number.isInteger(target) ? Math.round(target * k) : target * k);
const Icon: React.FC<{ type?: string; s: number; t: number; c?: string }> = ({ type, s, t, c }) =>
  type && drawable(type) && type !== 'custom' ? (
    <g transform={`translate(0 ${s / 2}) scale(${s / 100})`}>
      <PropArtwork type={type} t={t} color={c} />
    </g>
  ) : null;
const Arrow: React.FC<{ x1: number; y1: number; x2: number; y2: number; k: number; t: number; c?: string }> = ({
  x1,
  y1,
  x2,
  y2,
  k,
  t,
  c = I,
}) => {
  if (k <= 0) return null;
  const X = x1 + (x2 - x1) * k,
    Y = y1 + (y2 - y1) * k,
    a = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI,
    u = (t * 0.9) % 1;
  return (
    <g stroke={c} strokeWidth={7} strokeLinecap="round" fill="none">
      <path d={`M${x1} ${y1}L${X} ${Y}`} />
      <path transform={`translate(${X} ${Y}) rotate(${a})`} d="M-17 -13L0 0L-17 13" strokeLinejoin="round" />
      {k >= 1 && (
        <circle
          cx={x1 + (x2 - x1) * u}
          cy={y1 + (y2 - y1) * u}
          r={7}
          fill={COLORS.yellow}
          strokeWidth={3}
          opacity={Math.sin(u * Math.PI)}
        />
      )}
    </g>
  );
};
const st = { stroke: I, strokeWidth: 5.5, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const };

const KINDS: Record<string, (c: Ctx) => React.ReactNode> = {
  bars: ({ b, items, f, unit }) => {
    const max = Math.max(1e-9, ...items.map((i) => i.value ?? 0)),
      n = items.length,
      gap = b.w / n,
      bw = Math.min(190, gap * 0.62),
      // Few bars leave room for words that can be read on a phone.
      size = f * (n <= 3 ? 1.3 : n <= 5 ? 1.1 : 0.9),
      base = b.h - size * 2.3;
    return (
      <>
        <path d={`M-6 ${base}h${b.w + 12}`} {...st} />
        {items.map((it, i) => {
          const g = ease.back(it.k, 1.1),
            h = Math.max(6, ((it.value ?? 0) / max) * (base - size * 1.9) * g),
            x = gap * (i + 0.5);
          return (
            it.k > 0 && (
              <g key={i}>
                <rect
                  x={x - (bw * (1 + it.hot * 0.12)) / 2}
                  y={base - h}
                  width={bw * (1 + it.hot * 0.12)}
                  height={h}
                  rx={9}
                  fill={it.c}
                  {...st}
                />
                <T
                  s={count(it.value ?? 0, clamp(it.k)) + suffix(unit)}
                  x={x}
                  y={base - h - size * 0.72}
                  w={gap}
                  size={size * 1.15}
                />
                <T s={it.label} x={x} y={base + size * 1.2} w={gap * 0.94} size={size} />
              </g>
            )
          );
        })}
      </>
    );
  },
  line: ({ b, items, f, unit }) => {
    const vs = items.map((i) => i.value ?? 0),
      max = Math.max(...vs, 1e-9),
      min = Math.min(0, ...vs),
      n = items.length,
      base = b.h - f * 2.1;
    const pt = (i: number) => ({
      x: 40 + (i / Math.max(1, n - 1)) * (b.w - 100),
      y: base - ((vs[i] - min) / (max - min || 1)) * (base - f * 1.7),
    });
    let d = '';
    items.forEach((it, i) => {
      if (i === 0) d = `M${pt(0).x} ${pt(0).y}`;
      else if (it.k > 0) {
        const a = pt(i - 1),
          q = pt(i),
          k = clamp(it.k);
        d += `L${a.x + (q.x - a.x) * k} ${a.y + (q.y - a.y) * k}`;
      }
    });
    return (
      <>
        <path d={`M20 ${f}V${base}H${b.w}`} fill="none" {...st} />
        <path d={d} fill="none" stroke={items[0]?.c} strokeWidth={13} strokeLinecap="round" strokeLinejoin="round" />
        {items.map(
          (it, i) =>
            it.k > 0.6 && (
              <g key={i}>
                <circle cx={pt(i).x} cy={pt(i).y} r={11 + it.hot * 6} fill="#fff" {...st} />
                <T s={it.label} x={pt(i).x} y={base + f} w={b.w / n} size={f * (n <= 5 ? 1.05 : 0.85)} />
                {(i === n - 1 || it.hot > 0 || n < 6) && (
                  <T
                    s={fmt(vs[i]) + suffix(unit)}
                    x={pt(i).x}
                    y={pt(i).y - f * 0.95}
                    w={b.w / n}
                    size={f * 0.95}
                    halo
                  />
                )}
              </g>
            ),
        )}
      </>
    );
  },
  donut: ({ b, items, f, unit, portrait }) => {
    const total = items.reduce((s, i) => s + (i.value ?? 0), 0) || 1,
      R = Math.min(b.h * 0.42, b.w * (portrait ? 0.32 : 0.26)),
      cx = portrait ? b.w / 2 : R + 24,
      cy = portrait ? R + 14 : b.h / 2,
      L = 2 * Math.PI * R * 0.78;
    let acc = 0;
    return (
      <>
        {items.map((it, i) => {
          const share = (it.value ?? 0) / total,
            off = acc;
          acc += share;
          return (
            <circle
              key={i}
              cx={cx}
              cy={cy}
              r={R * 0.78}
              fill="none"
              stroke={it.c}
              strokeWidth={R * (0.4 + it.hot * 0.1)}
              strokeDasharray={`${share * L * ease.out(it.k)} ${L}`}
              transform={`rotate(${off * 360 - 90} ${cx} ${cy})`}
            />
          );
        })}
        <circle cx={cx} cy={cy} r={R * 0.98} fill="none" {...st} />
        <circle cx={cx} cy={cy} r={R * 0.58} fill="#fff" {...st} />
        <T
          s={`${Math.round(((items[0]?.value ?? 0) / total) * 100 * clamp(items[0]?.k ?? 1))}%`}
          x={cx}
          y={cy}
          w={R}
          size={R * 0.42}
        />
        {items.map(
          (it, i) =>
            it.k > 0 && (
              <g
                key={i}
                opacity={clamp(it.k * 2)}
                transform={
                  portrait
                    ? `translate(${40} ${2 * R + 60 + i * f * 1.5})`
                    : `translate(${2 * R + 80} ${b.h / 2 + (i - (items.length - 1) / 2) * f * 1.8})`
                }
              >
                <rect x={0} y={-f * 0.45} width={f * 0.9} height={f * 0.9} rx={7} fill={it.c} {...st} />
                <T
                  s={`${it.label}${it.value !== undefined ? `  ${fmt(it.value)}${suffix(unit)}` : ''}`}
                  x={f * 1.35}
                  y={0}
                  w={portrait ? b.w - 140 : b.w - 2 * R - 140}
                  size={f * 0.95}
                  anchor="start"
                />
              </g>
            ),
        )}
      </>
    );
  },
  flow: ({ b, items, f, t, portrait }) => {
    const n = items.length,
      vertical = (portrait && n > 3) || (!portrait && b.w < 1100 && n > 4),
      step = vertical ? b.h / n : b.w / n,
      w = vertical ? Math.min(560, b.w * 0.86) : Math.min(300, step - 56),
      h = vertical ? Math.min(118, step - 42) : Math.min(230, b.h * 0.55);
    const c = (i: number) => (vertical ? { x: b.w / 2, y: step * (i + 0.5) } : { x: step * (i + 0.5), y: b.h / 2 });
    return items.map((it, i) => {
      const p = c(i),
        q = i ? c(i - 1) : p,
        hasIcon = Boolean(it.icon && drawable(it.icon));
      return (
        <g key={i}>
          {i > 0 &&
            (vertical ? (
              <Arrow x1={q.x} y1={q.y + h / 2 + 7} x2={p.x} y2={p.y - h / 2 - 9} k={clamp(it.k * 2)} t={t} />
            ) : (
              <Arrow x1={q.x + w / 2 + 9} y1={q.y} x2={p.x - w / 2 - 12} y2={p.y} k={clamp(it.k * 2)} t={t} />
            ))}
          <Pop x={p.x} y={p.y} k={clamp(it.k * 1.4 - 0.4)} hot={it.hot}>
            <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={22} fill={it.hot ? COLORS.yellow : '#fff'} {...st} />
            <rect
              x={-w / 2}
              y={-h / 2}
              width={vertical ? 18 : w}
              height={vertical ? h : 18}
              rx={9}
              fill={it.c}
              {...st}
              strokeWidth={4}
            />
            {hasIcon ? (
              vertical ? (
                <>
                  <g transform={`translate(${-w / 2 + 78} 0)`}>
                    <Icon type={it.icon} s={h * 0.68} t={t} />
                  </g>
                  <T s={it.label} x={50} y={0} w={w - 190} size={f} />
                </>
              ) : (
                <>
                  <g transform={`translate(0 ${-h * 0.13})`}>
                    <Icon type={it.icon} s={h * 0.44} t={t} />
                  </g>
                  <T s={it.label} x={0} y={h * 0.31} w={w - 22} size={f * 0.88} />
                </>
              )
            ) : (
              <T s={it.label} x={vertical ? 9 : 0} y={vertical ? 0 : 8} w={w - 40} size={f} maxLines={3} />
            )}
          </Pop>
        </g>
      );
    });
  },
  cycle: ({ b, items, f, t }) => {
    const n = items.length,
      R = Math.min(b.w * 0.34, b.h * 0.36),
      cx = b.w / 2,
      cy = b.h / 2,
      a = (i: number) => (i / n) * 2 * Math.PI - Math.PI / 2;
    return (
      <>
        {items.map((it, i) => {
          const a0 = a(i) + 0.42,
            a1 = a(i + 1) - 0.42,
            k = clamp((items[(i + 1) % n].k || 0) * (i === n - 1 ? items[n - 1].k : 1)),
            e = a0 + (a1 - a0) * k;
          return (
            k > 0 && (
              <g key={i} fill="none" stroke={it.c} strokeWidth={10} strokeLinecap="round">
                <path
                  d={`M${cx + Math.cos(a0) * R} ${cy + Math.sin(a0) * R}A${R} ${R} 0 0 1 ${cx + Math.cos(e) * R} ${cy + Math.sin(e) * R}`}
                />
                <path
                  transform={`translate(${cx + Math.cos(e) * R} ${cy + Math.sin(e) * R}) rotate(${(e * 180) / Math.PI + 90})`}
                  d="M-16 -13L3 0L-16 13"
                  strokeLinejoin="round"
                />
              </g>
            )
          );
        })}
        {items.map((it, i) => (
          <Pop key={i} x={cx + Math.cos(a(i)) * R * 1.02} y={cy + Math.sin(a(i)) * R} k={it.k} hot={it.hot}>
            <rect
              x={-f * 2.9}
              y={-f * 0.95}
              width={f * 5.8}
              height={f * 1.9}
              rx={f * 0.95}
              fill={it.hot ? COLORS.yellow : '#fff'}
              {...st}
            />
            <T s={it.label} x={0} y={0} w={f * 5.2} size={f * 0.86} />
          </Pop>
        ))}
        <circle cx={cx + Math.cos(t * 1.6) * R} cy={cy + Math.sin(t * 1.6) * R} r={12} fill={COLORS.yellow} {...st} />
      </>
    );
  },
  network: ({ b, items, f, t }) => {
    const outs = Math.max(2, Math.min(5, items.length || 3)),
      L = [4, 6, 6, outs],
      pos = (l: number, i: number) => ({
        x: 40 + (l / 3) * (b.w - (items.some((q) => q.label) ? 300 : 80)),
        y: b.h / 2 + (i - (L[l] - 1) / 2) * Math.min(96, b.h / 6.3),
      });
    const intro = clamp((items[0]?.k ?? 1) * 1.0),
      r = Math.min(27, b.h / 18);
    return (
      <>
        {[0, 1, 2].map((l) =>
          Array.from({ length: L[l] }, (_, i) =>
            Array.from({ length: L[l + 1] }, (_, j) => {
              const p = pos(l, i),
                q = pos(l + 1, j),
                u = (t * 0.75 - l * 0.33 + 9) % 1,
                on = (i * 7 + j * 3 + l + Math.floor(t * 0.75)) % 4 === 0;
              return (
                <g key={`${l}${i}${j}`}>
                  <path
                    d={`M${p.x} ${p.y}L${q.x} ${q.y}`}
                    stroke={on ? COLORS.blue : '#CFD5E0'}
                    strokeWidth={on ? 4 : 2.4}
                    opacity={intro}
                  />
                  {on && intro >= 1 && u < 0.34 && (
                    <circle
                      cx={p.x + (q.x - p.x) * (u / 0.34)}
                      cy={p.y + (q.y - p.y) * (u / 0.34)}
                      r={8}
                      fill={COLORS.yellow}
                      stroke={I}
                      strokeWidth={3}
                    />
                  )}
                </g>
              );
            }),
          ),
        )}
        {L.map((n, l) =>
          Array.from({ length: n }, (_, i) => {
            const p = pos(l, i),
              it = l === 3 ? items[i] : undefined,
              lit = 0.5 + 0.5 * Math.sin(t * 4.7 - l * 2 + i * 1.7);
            return (
              <g key={`${l}n${i}`}>
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={r * (1 + (it?.hot ?? 0) * 0.3)}
                  fill={it?.hot ? COLORS.yellow : [COLORS.green, COLORS.blue, COLORS.purple, COLORS.orange][l]}
                  fillOpacity={0.35 + lit * 0.65}
                  {...st}
                />
                {it?.label && it.k > 0 && <T s={it.label} x={p.x + r + 16} y={p.y} w={200} size={f} anchor="start" />}
              </g>
            );
          }),
        )}
      </>
    );
  },
  layers: ({ b, items, f }) => {
    const n = items.length,
      h = Math.min(120, b.h / n - 12),
      y0 = b.h / 2 + (n * (h + 12)) / 2;
    return items.map((it, i) => {
      const w = b.w * (0.92 - i * (0.36 / Math.max(1, n))),
        y = y0 - (i + 1) * (h + 12) - (1 - ease.bounce(it.k)) * 300;
      return (
        it.k > 0 && (
          <g key={i} transform={`translate(${b.w / 2} ${y + h / 2}) scale(${1 + it.hot * 0.06})`}>
            <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={16} fill={it.c} {...st} />
            <T s={it.label} x={0} y={0} w={w - 40} size={f * 1.1} fill="#fff" />
          </g>
        )
      );
    });
  },
  versus: ({ b, items, f, t, portrait }) => {
    const [a, z] = items,
      w = b.w * 0.45,
      h = Math.min(b.h, portrait ? 520 : 480),
      cy = b.h / 2;
    return (
      <>
        {[a, z].map(
          (it, i) =>
            it && (
              <Pop key={i} x={i ? b.w - w / 2 : w / 2} y={cy} k={it.k} hot={it.hot * 0.5}>
                <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={26} fill="#fff" {...st} />
                <path
                  d={`M${-w / 2} ${-h / 2 + f * 2.1}v${-f * 2.1 + 26}q0 -26 26 -26h${w - 52}q26 0 26 26v${f * 2.1 - 26}z`}
                  fill={it.c}
                  {...st}
                />
                <T s={it.label} x={0} y={-h / 2 + f * 1.05} w={w - 26} size={f * 1.12} fill="#fff" />
                <g transform={`translate(0 ${it.note ? -h * 0.02 : h * 0.09})`}>
                  <Icon type={it.icon} s={h * 0.4} t={t} />
                </g>
                {it.note && (
                  <T
                    s={it.note}
                    x={0}
                    y={it.icon ? h * 0.34 : h * 0.08}
                    w={w - 36}
                    size={f * (it.icon ? 0.86 : 1.1)}
                    font={HAND}
                    maxLines={it.icon ? 2 : 5}
                  />
                )}
              </Pop>
            ),
        )}
        {z && (
          <Pop x={b.w / 2} y={cy} k={z.k}>
            <path
              d={
                Array.from({ length: 20 }, (_, i) => {
                  const q = i % 2 ? 46 : 64,
                    r = (i * Math.PI) / 10;
                  return `${i ? 'L' : 'M'}${Math.cos(r) * q} ${Math.sin(r) * q}`;
                }).join('') + 'Z'
              }
              fill={COLORS.yellow}
              {...st}
            />
            <T s="VS" x={0} y={0} w={90} size={52} />
          </Pop>
        )}
      </>
    );
  },
  timeline: ({ b, items, f, portrait }) => {
    const n = items.length,
      v = portrait && n > 3,
      at = (i: number) => (v ? { x: 90, y: (b.h / n) * (i + 0.5) } : { x: (b.w / n) * (i + 0.5), y: b.h / 2 }),
      last = items.reduce((m, it, i) => (it.k > 0 ? i + clamp(it.k) - 1 : m), 0),
      e = at(Math.max(0, last));
    return (
      <>
        <path d={v ? `M90 0V${e.y}` : `M0 ${b.h / 2}H${e.x}`} {...st} strokeWidth={10} />
        {items.map((it, i) => {
          const p = at(i);
          return (
            <Pop key={i} x={p.x} y={p.y} k={it.k} hot={it.hot}>
              <circle r={23} fill={it.c} {...st} />
              {v ? (
                <>
                  <T s={it.label} x={56} y={it.note ? -f * 0.55 : 0} w={b.w - 170} size={f * 1.25} anchor="start" />
                  <T s={it.note ?? ''} x={56} y={f * 0.72} w={b.w - 170} size={f * 0.86} font={HAND} anchor="start" />
                </>
              ) : (
                <>
                  <T s={it.label} x={0} y={-f * 1.7} w={b.w / n - 12} size={f * 1.3} />
                  <T s={it.note ?? ''} x={0} y={f * 1.9} w={b.w / n - 18} size={f * 0.86} font={HAND} maxLines={3} />
                </>
              )}
            </Pop>
          );
        })}
      </>
    );
  },
  checklist: ({ b, items, f }) => {
    const n = items.length,
      h = Math.min(116, b.h / n);
    return (
      <>
        {items.map((it, i) => {
          const y = b.h / 2 + (i - (n - 1) / 2) * h,
            k = ease.back(it.k),
            no = it.value === 0;
          return (
            it.k > 0 && (
              <g key={i} transform={`translate(${(1 - k) * -50} 0)`} opacity={clamp(it.k * 3)}>
                <rect
                  x={14}
                  y={y - f * 0.72}
                  width={f * 1.44}
                  height={f * 1.44}
                  rx={12}
                  fill={no ? '#FFE1E4' : '#DDF7E8'}
                  {...st}
                />
                <path
                  d={
                    no
                      ? `M${14 + f * 0.3} ${y - f * 0.4}l${f * 0.84} ${f * 0.84}M${14 + f * 1.14} ${y - f * 0.4}l${-f * 0.84} ${f * 0.84}`
                      : `M${14 + f * 0.26} ${y}l${f * 0.36} ${f * 0.42}l${f * 0.74} ${-f * 1.05}`
                  }
                  fill="none"
                  stroke={no ? COLORS.red : COLORS.green}
                  strokeWidth={13}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeDasharray={120}
                  strokeDashoffset={120 * (1 - clamp(it.k * 1.6 - 0.6))}
                />
                <T s={it.label} x={f * 2.1} y={y} w={b.w - f * 2.6} size={f * (1.18 + it.hot * 0.15)} anchor="start" />
              </g>
            )
          );
        })}
      </>
    );
  },
  tokens: ({ b, items, f }) => {
    const size = f * 1.3,
      rows: { it: Item; w: number }[][] = [[]];
    let x = 0;
    for (const it of items) {
      const w = Math.max(size * 1.2, it.label.length * size * 0.5 + 38);
      if (x + w > b.w && rows.at(-1)!.length) {
        rows.push([]);
        x = 0;
      }
      rows.at(-1)!.push({ it, w });
      x += w + 12;
    }
    const rh = size * 1.75;
    return rows.map((row, r) => {
      const tw = row.reduce((s, q) => s + q.w + 12, -12);
      let cx = (b.w - tw) / 2;
      const y = b.h / 2 + (r - (rows.length - 1) / 2) * (rh + 14);
      return row.map(({ it, w }, i) => {
        const px = cx + w / 2;
        cx += w + 12;
        const blank = /^[_?.\s]+$/.test(it.label);
        return (
          <Pop key={`${r}${i}`} x={px} y={y} k={it.k} hot={it.hot}>
            <rect
              x={-w / 2}
              y={-rh / 2}
              width={w}
              height={rh}
              rx={15}
              fill={it.hot ? COLORS.yellow : blank ? '#fff' : it.c}
              fillOpacity={it.hot || blank ? 1 : 0.26}
              {...st}
              strokeDasharray={blank && !it.hot ? '15 11' : undefined}
            />
            <T s={blank ? '?' : it.label} x={0} y={0} w={w - 12} size={size} maxLines={1} />
          </Pop>
        );
      });
    });
  },
  probabilities: ({ b, items, f, unit }) => {
    const max = Math.max(...items.map((i) => i.value ?? 0), 1),
      n = items.length,
      h = Math.min(108, b.h / n),
      lw = b.w * 0.3;
    return items.map((it, i) => {
      const y = b.h / 2 + (i - (n - 1) / 2) * h,
        k = ease.out(it.k),
        w = Math.max(12, ((it.value ?? 0) / max) * (b.w - lw - f * 3.2) * k);
      return (
        it.k > 0 && (
          <g key={i} opacity={clamp(it.k * 3)}>
            <T s={it.label} x={lw - 18} y={y} w={lw - 14} size={f * 1.15} anchor="end" maxLines={1} />
            <rect
              x={lw}
              y={y - h * 0.29}
              width={w}
              height={h * 0.58}
              rx={11}
              fill={it.hot ? COLORS.yellow : i === 0 ? COLORS.green : it.c}
              fillOpacity={i === 0 || it.hot ? 1 : 0.6}
              {...st}
            />
            <T
              s={`${count(it.value ?? 0, clamp(it.k))}${unit || '%'}`}
              x={lw + w + 16}
              y={y}
              w={f * 3}
              size={f * 1.1}
              anchor="start"
              maxLines={1}
            />
          </g>
        )
      );
    });
  },
  grid: ({ b, items, t, f }) => {
    const n = Math.max(items.length, 1),
      cols = items.length > 1 ? Math.ceil(Math.sqrt(n * (b.w / b.h))) : 9,
      rows = items.length > 1 ? Math.ceil(n / cols) : 5,
      s = Math.min(b.w / cols, b.h / rows, 160),
      x0 = (b.w - s * cols) / 2,
      y0 = (b.h - s * rows) / 2,
      k = items[0]?.k ?? 1;
    return Array.from({ length: items.length > 1 ? n : cols * rows }, (_, i) => {
      const r = Math.floor(i / cols),
        c = i % cols,
        it = items.length > 1 ? items[i] : undefined,
        q = it ? it.k : clamp(k * 3 - (r + c) * 0.15),
        v = 0.5 + 0.5 * Math.sin(t * 2.4 + r * 1.3 + c * 0.9);
      return (
        <Pop key={i} x={x0 + (c + 0.5) * s} y={y0 + (r + 0.5) * s} k={q} hot={it?.hot}>
          <rect
            x={-s * 0.45}
            y={-s * 0.45}
            width={s * 0.9}
            height={s * 0.9}
            rx={s * 0.12}
            fill={it?.hot ? COLORS.yellow : (it?.c ?? COLORS.blue)}
            fillOpacity={it ? 0.8 : 0.15 + v * 0.7}
            {...st}
            strokeWidth={4}
          />
          {it && <T s={it.label} x={0} y={0} w={s * 0.8} size={f * 0.9} />}
        </Pop>
      );
    });
  },
  counter: ({ b, items, f, unit }) => {
    const it = items[0];
    if (!it) return null;
    const k = ease.out(it.k),
      s = Math.min(b.w / 5, b.h * 0.48, 300);
    return (
      <g transform={`translate(${b.w / 2} ${b.h / 2}) scale(${0.8 + 0.2 * ease.back(it.k)})`}>
        <T s={count(it.value ?? 0, k) + suffix(unit)} x={0} y={-f} w={b.w} size={s} fill={it.c} halo maxLines={1} />
        <T s={it.label} x={0} y={s * 0.62} w={b.w * 0.9} size={f * 1.5} />
      </g>
    );
  },
  equation: ({ b, items, f }) => {
    const size = f * 1.55,
      op = (s: string) => /^[+=x×÷/→>-]$/.test(s.trim()),
      w = items.map((i) => (op(i.label) ? size * 1.05 : Math.max(size * 1.7, i.label.length * size * 0.47 + 42))),
      total = w.reduce((s, q) => s + q + 12, -12),
      z = Math.min(1, b.w / total);
    let x = -total / 2;
    return (
      <g transform={`translate(${b.w / 2} ${b.h / 2}) scale(${z})`}>
        {items.map((it, i) => {
          const cx = x + w[i] / 2;
          x += w[i] + 12;
          return (
            <Pop key={i} x={cx} y={0} k={it.k} hot={it.hot}>
              {op(it.label) ? (
                <T s={it.label} x={0} y={0} w={size * 2} size={size * 1.3} />
              ) : (
                <>
                  <rect x={-w[i] / 2} y={-size * 0.95} width={w[i]} height={size * 1.9} rx={18} fill={it.c} {...st} />
                  <T s={it.label} x={0} y={0} w={w[i] - 18} size={size} fill="#fff" />
                </>
              )}
            </Pop>
          );
        })}
      </g>
    );
  },
};

export const DiagramAnimation: React.FC<{
  track: DiagramTrack;
  t: number;
  area: Box;
  portrait: boolean;
  tempo: number;
}> = ({ track, t, area, portrait, tempo }) => {
  if (t < track.t || t > track.until + 0.25) return null;
  const inn = ease.back(((t - track.t) * tempo) / 0.4, 1.1),
    out = t > track.until ? 1 - (t - track.until) / 0.25 : 1,
    f = portrait ? 46 : 40;
  const pad = 36,
    titleH = track.def.title ? f * 2 : 0;
  const items: Item[] = track.def.items.map((it, i) => {
    let value = it.value,
      hot = 0;
    for (const e of track.events) {
      const u = (t - e.t) * tempo;
      if (u < 0) continue;
      if (e.do === 'highlight') hot = Math.round(e.amount ?? 1) === i + 1 ? ease.back(clamp(u / 0.3)) : 0;
      if (e.do === 'update' && Math.round(e.amount ?? 1) === i + 1 && e.value !== undefined)
        value = (value ?? 0) + (e.value - (value ?? 0)) * ease.inOut(clamp(u / 0.7));
    }
    return {
      ...it,
      value,
      c: it.color ? color(it.color) : PAL[i % PAL.length],
      k: clamp(((t - track.itemT[i]) * tempo) / 0.5),
      hot,
      at: track.itemT[i],
    };
  });
  const bare = ['tokens', 'equation', 'counter', 'versus'].includes(track.def.type);
  const b = { x: 0, y: 0, w: area.w - 2 * pad, h: area.h - 2 * pad - titleH };
  return (
    <g
      transform={`translate(${area.x + area.w / 2} ${area.y + area.h / 2}) scale(${Math.max(0.001, inn * out)}) translate(${-area.w / 2} ${-area.h / 2})`}
    >
      {!bare && (
        <rect width={area.w} height={area.h} rx={30} fill="#fff" fillOpacity={0.94} stroke={I} strokeWidth={5.5} />
      )}
      {track.def.title && (
        <T s={track.def.title} x={area.w / 2} y={pad + f * 0.5} w={area.w - 2 * pad} size={f * 1.25} maxLines={1} />
      )}
      <g transform={`translate(${pad} ${pad + titleH})`}>
        {(KINDS[track.def.type] ?? KINDS.checklist)({ b, items, t, f, unit: track.def.unit ?? '', portrait })}
      </g>
    </g>
  );
};
export const DIAGRAM_KINDS = Object.keys(KINDS);
