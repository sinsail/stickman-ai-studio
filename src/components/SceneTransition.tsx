import React from 'react';
import { COLORS } from '../core/catalog';
import { clamp, ease, rnd } from '../animation-engine/math';

/**
 * Every transition is "cover, then reveal": scene A ends fully covered and scene B starts fully covered.
 * That is what lets scenes render as independent clips and still cut together seamlessly.
 * cover = 1 means nothing of the scene is visible.
 */
export const coverContent = (type: string, cover: number, phase: 'in' | 'out', W: number): React.CSSProperties => {
  const c = clamp(cover);
  if (type === 'whip')
    return {
      transform: `translateX(${(phase === 'out' ? -1 : 1) * ease.in(c) * W}px)`,
      filter: c > 0.05 ? `blur(${c * 14}px)` : undefined,
    };
  if (type === 'zoom') return { transform: `scale(${phase === 'out' ? 1 + ease.in(c) * 2.4 : 1 - ease.in(c) * 0.5})` };
  return {};
};
export const SceneTransition: React.FC<{ type: string; cover: number; phase: 'in' | 'out'; W: number; H: number }> = ({
  type,
  cover,
  phase,
  W,
  H,
}) => {
  const c = clamp(cover);
  if (c <= 0 || type === 'cut') return null;
  const e = phase === 'out' ? ease.inOut(c) : ease.inOut(c),
    out = phase === 'out',
    I = COLORS.ink;
  const svg = (children: React.ReactNode) => (
    <svg width={W} height={H} style={{ position: 'absolute', inset: 0 }}>
      {children}
    </svg>
  );
  switch (type) {
    case 'iris': {
      const R = Math.hypot(W, H) / 2;
      return svg(
        <>
          <mask id="iris">
            <rect width={W} height={H} fill="#fff" />
            <circle cx={W / 2} cy={H * 0.48} r={R * (1 - e)} fill="#000" />
          </mask>
          <rect width={W} height={H} fill={I} mask="url(#iris)" />
          <circle cx={W / 2} cy={H * 0.48} r={R * (1 - e)} fill="none" stroke={COLORS.orange} strokeWidth={22} />
        </>,
      );
    }
    case 'paper':
      return svg(
        <g transform={`translate(0 ${out ? (1 - e) * (H + 80) : -(1 - e) * (H + 80)})`}>
          <path
            d={`M-20 ${-40}${Array.from({ length: 12 }, (_, i) => `l${W / 22} ${i % 2 ? 26 : -26}`).join('')}l${W} 0V${H + 60}H-20z`}
            fill="#FFF6DF"
            stroke={I}
            strokeWidth={8}
          />
          <rect width={W} height={H} fill="#FFF6DF" />
        </g>,
      );
    case 'ink':
      return svg(
        <g fill={I}>
          {Array.from({ length: 26 }, (_, i) => (
            <circle
              key={i}
              cx={rnd(i, 5) * W}
              cy={rnd(i, 6) * H}
              r={clamp(e * 1.6 - rnd(i, 7) * 0.5) * Math.max(W, H) * 0.36}
            />
          ))}
          {e > 0.97 && <rect width={W} height={H} />}
        </g>,
      );
    case 'stripes':
      return svg(
        <g>
          {Array.from({ length: 9 }, (_, i) => {
            const k = clamp(e * 1.7 - (out ? i : 8 - i) * 0.0875),
              h = H / 9 + 2;
            return (
              <rect
                key={i}
                x={out ? 0 : W * (1 - k)}
                y={(i * H) / 9 - 1}
                width={W * k}
                height={h}
                fill={[COLORS.orange, COLORS.yellow, COLORS.blue][i % 3]}
              />
            );
          })}
        </g>,
      );
    case 'doors':
      return svg(
        <g stroke={I} strokeWidth={10} fill={COLORS.blue}>
          <rect
            x={-20}
            y={-20}
            width={W / 2 + 20}
            height={H + 40}
            transform={`translate(${-(1 - e) * (W / 2 + 40)} 0)`}
          />
          <rect
            x={W / 2}
            y={-20}
            width={W / 2 + 20}
            height={H + 40}
            transform={`translate(${(1 - e) * (W / 2 + 40)} 0)`}
          />
          <circle cx={W / 2 - 50 - (1 - e) * (W / 2 + 40)} cy={H / 2} r={18} fill={COLORS.yellow} />
          <circle cx={W / 2 + 50 + (1 - e) * (W / 2 + 40)} cy={H / 2} r={18} fill={COLORS.yellow} />
        </g>,
      );
    case 'whip':
    case 'zoom':
      return (
        <div style={{ position: 'absolute', inset: 0, background: '#FFFEFA', opacity: clamp((c - 0.55) / 0.45) }} />
      );
    default: {
      const x = (k: number) => (out ? -W * 1.35 + k * W * 1.35 : (1 - k) * W * 1.35);
      const panel = (k: number, f: string) => (
        <path d={`M${x(k) - 40} 0h${W * 1.2}l${W * 0.12} ${H}h${-W * 1.32}z`} fill={f} />
      );
      return svg(
        <>
          {panel(clamp(e * 1.25), COLORS.yellow)}
          {panel(e, COLORS.orange)}
        </>,
      );
    }
  }
};
