/**
 * Hand-drawn line wobble ("boil"). Outlines are re-traced with a little noise that changes a few times a second.
 * Doing this to the geometry instead of with an SVG displacement filter renders about three times faster.
 * It walks the element tree, so everything beneath it has to be hook-free.
 */
import React from 'react';

const h = (x: number, y: number, s: number) => {
  let n = (x * 374761393 + y * 668265263 + s * 974711) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return (((n ^ (n >>> 16)) >>> 0) / 4294967295) * 2 - 1;
};
const sm = (t: number) => t * t * (3 - 2 * t);
const noise = (x: number, y: number, s: number) => {
  const i = Math.floor(x),
    j = Math.floor(y),
    u = sm(x - i),
    v = sm(y - j);
  return (
    (h(i, j, s) * (1 - u) + h(i + 1, j, s) * u) * (1 - v) + (h(i, j + 1, s) * (1 - u) + h(i + 1, j + 1, s) * u) * v
  );
};

type P = [number, number];
const NEED: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };
/** Path data to point lists, sampled about every `step` units. */
function flatten(d: string, step: number): { pts: P[]; closed: boolean }[] {
  const out: { pts: P[]; closed: boolean }[] = [];
  let cur: { pts: P[]; closed: boolean } | null = null,
    x = 0,
    y = 0,
    sx = 0,
    sy = 0,
    cx = 0,
    cy = 0,
    prev = '';
  const line = (a: number, b: number) => {
    const n = Math.max(1, Math.ceil(Math.hypot(a - x, b - y) / step));
    for (let i = 1; i <= n; i++) cur!.pts.push([x + ((a - x) * i) / n, y + ((b - y) * i) / n]);
    x = a;
    y = b;
  };
  const curve = (f: (t: number) => P, len: number) => {
    const n = Math.min(60, Math.max(3, Math.ceil(len / step)));
    for (let i = 1; i <= n; i++) cur!.pts.push(f(i / n));
    [x, y] = cur!.pts.at(-1)!;
  };
  for (const m of d.matchAll(/([a-zA-Z])([^a-zA-Z]*(?:e[-+]?\d+[^a-zA-Z]*)*)/g)) {
    let c = m[1];
    const U = c.toUpperCase(),
      need = NEED[U];
    if (need === undefined) return [];
    const nums: number[] = [];
    if (U === 'A') {
      const re = /\s*,?\s*([-+]?(?:\d*\.\d+|\d+\.?)(?:e[-+]?\d+)?)/y;
      let k = 0;
      while (re.lastIndex < m[2].length) {
        if (k % 7 === 3 || k % 7 === 4) {
          const q = m[2].slice(re.lastIndex).match(/^[\s,]*([01])/);
          if (!q) break;
          nums.push(Number(q[1]));
          re.lastIndex += q[0].length;
        } else {
          const q = re.exec(m[2]);
          if (!q) break;
          nums.push(Number(q[1]));
        }
        k++;
      }
    } else for (const q of m[2].matchAll(/[-+]?(?:\d*\.\d+|\d+\.?)(?:e[-+]?\d+)?/g)) nums.push(Number(q[0]));
    for (let i = 0; i === 0 || i + need <= nums.length; i += need || 1) {
      const a = nums.slice(i, i + need),
        r = c !== U,
        ox = r ? x : 0,
        oy = r ? y : 0;
      if (U === 'Z') {
        if (cur) {
          if (Math.hypot(sx - x, sy - y) > 0.01) line(sx, sy);
          cur.closed = true;
        }
        x = sx;
        y = sy;
        prev = 'Z';
        break;
      }
      if (a.length < need) break;
      if (U === 'M') {
        x = a[0] + ox;
        y = a[1] + oy;
        sx = x;
        sy = y;
        cur = { pts: [[x, y]], closed: false };
        out.push(cur);
        c = r ? 'l' : 'L';
        prev = 'M';
        if (i + 4 > nums.length) break;
        for (let k = 2; k + 2 <= nums.length; k += 2) line(nums[k] + (r ? x : 0), nums[k + 1] + (r ? y : 0));
        break;
      }
      if (!cur || cur.closed) {
        cur = { pts: [[x, y]], closed: false };
        out.push(cur);
        sx = x;
        sy = y;
      }
      if (U === 'L') line(a[0] + ox, a[1] + oy);
      else if (U === 'H') line(a[0] + ox, y);
      else if (U === 'V') line(x, a[0] + oy);
      else if (U === 'C' || U === 'S') {
        const q =
            U === 'C' ? a : [...(/[CS]/.test(prev) ? [2 * x - cx - ox, 2 * y - cy - oy] : [x - ox, y - oy]), ...a],
          [x0, y0] = [x, y],
          x1 = q[0] + ox,
          y1 = q[1] + oy,
          x2 = q[2] + ox,
          y2 = q[3] + oy,
          x3 = q[4] + ox,
          y3 = q[5] + oy;
        curve(
          (t) => {
            const w = 1 - t;
            return [
              w * w * w * x0 + 3 * w * w * t * x1 + 3 * w * t * t * x2 + t * t * t * x3,
              w * w * w * y0 + 3 * w * w * t * y1 + 3 * w * t * t * y2 + t * t * t * y3,
            ];
          },
          Math.hypot(x1 - x0, y1 - y0) + Math.hypot(x2 - x1, y2 - y1) + Math.hypot(x3 - x2, y3 - y2),
        );
        cx = x2;
        cy = y2;
      } else if (U === 'Q' || U === 'T') {
        const [x0, y0] = [x, y],
          x1 = U === 'Q' ? a[0] + ox : /[QT]/.test(prev) ? 2 * x - cx : x,
          y1 = U === 'Q' ? a[1] + oy : /[QT]/.test(prev) ? 2 * y - cy : y,
          x2 = a[need - 2] + ox,
          y2 = a[need - 1] + oy;
        curve(
          (t) => {
            const w = 1 - t;
            return [w * w * x0 + 2 * w * t * x1 + t * t * x2, w * w * y0 + 2 * w * t * y1 + t * t * y2];
          },
          Math.hypot(x1 - x0, y1 - y0) + Math.hypot(x2 - x1, y2 - y1),
        );
        cx = x1;
        cy = y1;
      } else if (U === 'A') {
        let rx = Math.abs(a[0]),
          ry = Math.abs(a[1]);
        const f = (a[2] * Math.PI) / 180,
          ex = a[5] + ox,
          ey = a[6] + oy,
          C = Math.cos(f),
          Sn = Math.sin(f),
          dx = (x - ex) / 2,
          dy = (y - ey) / 2,
          px = C * dx + Sn * dy,
          py = -Sn * dx + C * dy;
        if (!rx || !ry || (!dx && !dy)) line(ex, ey);
        else {
          const l = (px * px) / (rx * rx) + (py * py) / (ry * ry);
          if (l > 1) {
            rx *= Math.sqrt(l);
            ry *= Math.sqrt(l);
          }
          const k =
              (a[3] === a[4] ? -1 : 1) *
              Math.sqrt(
                Math.max(
                  0,
                  (rx * rx * ry * ry - rx * rx * py * py - ry * ry * px * px) / (rx * rx * py * py + ry * ry * px * px),
                ),
              ),
            qx = (k * rx * py) / ry,
            qy = (-k * ry * px) / rx,
            mx = C * qx - Sn * qy + (x + ex) / 2,
            my = Sn * qx + C * qy + (y + ey) / 2;
          const t0 = Math.atan2((py - qy) / ry, (px - qx) / rx);
          let dt = Math.atan2((-py - qy) / ry, (-px - qx) / rx) - t0;
          if (a[4] && dt < 0) dt += 2 * Math.PI;
          if (!a[4] && dt > 0) dt -= 2 * Math.PI;
          curve(
            (t) => {
              const w = t0 + dt * t;
              return [
                mx + C * rx * Math.cos(w) - Sn * ry * Math.sin(w),
                my + Sn * rx * Math.cos(w) + C * ry * Math.sin(w),
              ];
            },
            Math.abs(dt) * Math.max(rx, ry),
          );
        }
      }
      prev = U;
    }
  }
  return out;
}
const cache = new Map<string, string>();
export function wobble(d: string, k: number, seed: number, amp: number): string {
  const key = `${k}|${seed}|${amp}|${d}`,
    hit = cache.get(key);
  if (hit !== undefined) return hit;
  const f = k / 34,
    a = amp / k,
    n = (v: number) => Math.round(v * 100) / 100;
  let s = '';
  for (const { pts, closed } of flatten(d, 11 / k)) {
    if (pts.length < 2) continue;
    s +=
      pts
        .map(
          ([x, y], i) =>
            `${i ? 'L' : 'M'}${n(x + noise(x * f, y * f, seed) * a)} ${n(y + noise(x * f + 40, y * f + 9, seed + 50) * a)}`,
        )
        .join('') + (closed ? 'Z' : '');
  }
  if (!s) s = d;
  if (cache.size > 20000) cache.clear();
  cache.set(key, s);
  return s;
}
const N = (v: unknown, d = 0) => (v === undefined || v === null ? d : Number(v));
/* eslint-disable @typescript-eslint/no-explicit-any */
function toPath(type: string, p: any): [string, Record<string, unknown>] | null {
  if (type === 'path') {
    const { d, ...r } = p;
    return d ? [d, r] : null;
  }
  if (type === 'line') {
    const { x1, y1, x2, y2, ...r } = p;
    return [`M${N(x1)} ${N(y1)}L${N(x2)} ${N(y2)}`, r];
  }
  if (type === 'circle' || type === 'ellipse') {
    const { cx, cy, r, rx, ry, ...o } = p,
      a = N(rx ?? r),
      b = N(ry ?? r),
      x = N(cx),
      y = N(cy);
    return a > 0 && b > 0 ? [`M${x - a} ${y}A${a} ${b} 0 0 1 ${x + a} ${y}A${a} ${b} 0 0 1 ${x - a} ${y}Z`, o] : null;
  }
  if (type === 'rect') {
    const { x: X, y: Y, width, height, rx, ry, ...o } = p,
      x = N(X),
      y = N(Y),
      w = Number(width),
      q = Number(height);
    if (!(w > 0) || !(q > 0)) return null;
    const c = Math.min(N(rx ?? ry), w / 2, q / 2);
    return [
      c > 0
        ? `M${x + c} ${y}H${x + w - c}A${c} ${c} 0 0 1 ${x + w} ${y + c}V${y + q - c}A${c} ${c} 0 0 1 ${x + w - c} ${y + q}H${x + c}A${c} ${c} 0 0 1 ${x} ${y + q - c}V${y + c}A${c} ${c} 0 0 1 ${x + c} ${y}Z`
        : `M${x} ${y}H${x + w}V${y + q}H${x}Z`,
      o,
    ];
  }
  return null;
}
const SKIP = new Set([
  'text',
  'defs',
  'clipPath',
  'filter',
  'linearGradient',
  'radialGradient',
  'pattern',
  'mask',
  'foreignObject',
  'image',
]);
const small = (type: string, p: any, k: number) =>
  (type === 'circle' ? N(p.r) : type === 'ellipse' ? Math.min(N(p.rx), N(p.ry)) : 99) * k < 9;
function walk(node: React.ReactNode, k: number, seed: number, amp: number): React.ReactNode {
  if (Array.isArray(node)) return node.map((q) => walk(q, k, seed, amp));
  if (!React.isValidElement(node)) return node;
  const el = node as React.ReactElement<any>,
    t = el.type as any;
  if (typeof t === 'function') {
    const r = walk(t(el.props), k, seed, amp);
    return el.key !== null ? <React.Fragment key={el.key}>{r}</React.Fragment> : r;
  }
  if (typeof t !== 'string')
    return React.cloneElement(el, undefined, ...React.Children.toArray(walkKids(el, k, seed, amp)));
  if (SKIP.has(t)) return el;
  let q = k;
  if (typeof el.props.transform === 'string')
    for (const m of el.props.transform.matchAll(/scale\(\s*([-\d.e]+)(?:[\s,]+([-\d.e]+))?/g))
      q *= Math.max(Math.abs(Number(m[1])), Math.abs(Number(m[2] ?? m[1])));
  if (t !== 'g' && t !== 'svg') {
    if (small(t, el.props, q) || q < 0.05) return el;
    const g = toPath(t, el.props);
    if (!g) return el;
    const step = Math.round(Math.pow(1.25, Math.round(Math.log(q) / Math.log(1.25))) * 1000) / 1000; // coarse steps keep the cache useful while things scale
    return <path key={el.key ?? undefined} {...g[1]} d={wobble(g[0], step, seed, amp)} />;
  }
  return el.props.children === undefined ? el : React.cloneElement(el, undefined, walkKids(el, q, seed, amp));
}
const walkKids = (el: React.ReactElement<any>, k: number, seed: number, amp: number) =>
  walk(el.props.children, k, seed, amp);

export const Boil: React.FC<{ on: boolean; seed: number; amp: number; children: React.ReactNode }> = ({
  on,
  seed,
  amp,
  children,
}) => <>{on ? walk(children, 1, seed, amp) : children}</>;
