import React from 'react';
import { COLORS } from '../core/catalog';
import { clamp, ease, type Pt } from '../animation-engine/math';
import { HAND, DISPLAY } from './theme';

/** Lives in screen space so it can never be cropped by the camera; the tail tracks the speaker's head. */
export const SpeechBubble: React.FC<{
  text: string;
  style: string;
  u: number;
  dur: number;
  head: Pt;
  headR: number;
  W: number;
  H: number;
  portrait: boolean;
  side?: number;
  minY?: number;
}> = ({ text, style, u, dur, head, headR, W, H, portrait, side = 0, minY = 0 }) => {
  if (u < 0 || u > dur + 0.15) return null;
  const k = Math.max(0.001, u > dur ? 1 - (u - dur) / 0.15 : ease.back(u / 0.26, 2.2));
  const fs = portrait ? 56 : 46,
    maxChars = portrait ? 17 : 21;
  const lines: string[] = [];
  let cur = '';
  for (const w of text.split(' ')) {
    if (cur && (cur + ' ' + w).length > maxChars) {
      lines.push(cur);
      cur = w;
    } else cur = cur ? `${cur} ${w}` : w;
  }
  lines.push(cur);
  const shout = style === 'shout',
    thought = style === 'thought';
  const w = Math.max(150, Math.max(...lines.map((l) => l.length)) * fs * (shout ? 0.5 : 0.45) + 70),
    h = lines.length * fs * 1.04 + 46;
  const dir = side || (head.x > W * 0.6 ? -1 : 1);
  let x = clamp(head.x + dir * (headR * 0.8 + w * 0.42), w / 2 + 28, W - w / 2 - 28);
  let y = clamp(head.y - headR * 1.55 - h / 2, h / 2 + 26 + minY, H - h);
  const overlap = Math.abs(x - head.x) < w / 2 + headR && Math.abs(y - head.y) < h / 2 + headR * 1.05;
  if (overlap) {
    x = clamp(head.x + dir * (headR * 1.45 + w / 2), w / 2 + 28, W - w / 2 - 28);
    y = Math.max(y, head.y - h * 0.35);
  }
  const tx = clamp(head.x - x + (x > head.x ? headR * 0.6 : -headR * 0.6), -w * 1.2, w * 1.2),
    ty = clamp(head.y - headR * 0.35 - y, -h, h * 2.5);
  const I = COLORS.ink,
    sw = 6;
  const L = Math.hypot(tx, ty) || 1,
    nx = -ty / L,
    ny = tx / L,
    b = 19,
    edge = 0.25;
  const spiky =
    Array.from({ length: 28 }, (_, i) => {
      const a = (i / 28) * Math.PI * 2,
        r = i % 2 ? 1.03 : 1.27;
      return `${i ? 'L' : 'M'}${(Math.cos(a) * (w / 2) * r).toFixed(1)} ${(Math.sin(a) * (h / 2) * r * 1.1).toFixed(1)}`;
    }).join('') + 'Z';
  return (
    <g transform={`translate(${x} ${y}) scale(${k}) rotate(${Math.sin(u * 2.2) * 0.8})`}>
      {thought ? (
        <g fill="#fff" stroke={I} strokeWidth={sw}>
          <circle cx={tx * 0.86} cy={ty * 0.86} r={9} />
          <circle cx={tx * 0.64} cy={ty * 0.68} r={15} />
        </g>
      ) : (
        <path
          d={`M${nx * b + tx * edge} ${ny * b + ty * edge}L${tx * 0.88} ${ty * 0.88}L${-nx * b + tx * edge} ${-ny * b + ty * edge}`}
          fill="#fff"
          stroke={I}
          strokeWidth={sw}
          strokeLinejoin="round"
        />
      )}
      {shout ? (
        <path d={spiky} fill={COLORS.yellow} stroke={I} strokeWidth={sw} strokeLinejoin="round" />
      ) : (
        <rect
          x={-w / 2}
          y={-h / 2}
          width={w}
          height={h}
          rx={thought ? h / 2 : 32}
          fill="#fff"
          stroke={I}
          strokeWidth={sw}
          strokeDasharray={style === 'whisper' ? '16 12' : undefined}
        />
      )}
      {!thought && !shout && (
        <path
          d={`M${nx * (b - 5) + tx * edge * 0.6} ${ny * (b - 5) + ty * edge * 0.6}L${tx * 0.74} ${ty * 0.74}L${-nx * (b - 5) + tx * edge * 0.6} ${-ny * (b - 5) + ty * edge * 0.6}Z`}
          fill="#fff"
        />
      )}
      <text
        textAnchor="middle"
        fontFamily={shout ? DISPLAY : HAND}
        fontWeight={shout ? 900 : 400}
        fontSize={fs}
        fill={I}
      >
        {lines.map((l, i) => (
          <tspan key={i} x={0} y={(i - (lines.length - 1) / 2) * fs * 1.04 + fs * 0.33}>
            {l}
          </tspan>
        ))}
      </text>
    </g>
  );
};
