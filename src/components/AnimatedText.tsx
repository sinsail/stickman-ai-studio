import React from 'react';
import { COLORS, color } from '../core/catalog';
import type { ResolvedScene, TextTrack } from '../animation-engine/resolve';
import { clamp, ease } from '../animation-engine/math';
import { subtitleCards } from '../subtitles/chunks';
import { DISPLAY, HAND } from './theme';

const I = COLORS.ink;
const dark = (c: string) => c === COLORS.yellow || c === COLORS.white || c === COLORS.paper;
export const AnimatedText: React.FC<{ track: TextTrack; t: number; W: number; portrait: boolean }> = ({
  track,
  t,
  W,
  portrait,
}) => {
  const { def } = track;
  if (t < track.t || t > track.until + 0.2) return null;
  const u = t - track.t,
    out = t > track.until ? 1 - (t - track.until) / 0.2 : 1,
    c = color(def.color, def.style === 'stamp' ? 'red' : def.style === 'marker' ? 'yellow' : 'orange');
  const z = portrait ? 1.12 : 1,
    len = def.text.length;
  const fit = (size: number, width: number) =>
    Math.min(size, (width * (portrait ? 2.1 : 1.9)) / Math.max(1, len * 0.46));
  const side = def.pos.endsWith('left') ? 'left' : def.pos.endsWith('right') ? 'right' : 'center';
  const wide = side === 'center' ? W * (portrait ? 0.9 : 0.78) : W * (portrait ? 0.46 : 0.4);
  const top = def.pos.startsWith('top') ? (portrait ? 170 : 62) : portrait ? 520 : 300;
  const box: React.CSSProperties = {
    position: 'absolute',
    top,
    width: wide,
    left: side === 'left' ? W * 0.04 : side === 'right' ? W * 0.96 - wide : (W - wide) / 2,
    display: 'flex',
    justifyContent: 'center',
    textAlign: 'center',
    opacity: clamp(out),
    lineHeight: 0.98,
  };
  const words = def.text.split(' ');
  const pop = (i: number, gap = 0.07) => {
    const k = ease.back((u - i * gap) / 0.28, 2.2);
    return {
      display: 'inline-block',
      transform: `translateY(${(1 - k) * 34}px) scale(${Math.max(0, 0.5 + 0.5 * k)}) rotate(${(1 - k) * (i % 2 ? 9 : -9)}deg)`,
      opacity: clamp((u - i * gap) * 12),
      margin: '0 0.12em',
    };
  };
  const halo: React.CSSProperties = { WebkitTextStroke: '14px #fff', paintOrder: 'stroke fill' };
  const base: React.CSSProperties = { fontFamily: DISPLAY, fontWeight: 900, color: I, fontSize: fit(104 * z, wide) };
  switch (def.style) {
    case 'title':
      return (
        <div style={box}>
          <div style={{ ...base, ...halo }}>
            {words.map((w, i) => (
              <span key={i} style={pop(i)}>
                {w}
              </span>
            ))}
          </div>
        </div>
      );
    case 'stat':
      return (
        <div style={box}>
          <div
            style={{
              ...base,
              ...halo,
              fontSize: fit(190 * z, wide),
              color: dark(c) ? I : c,
              transform: `scale(${ease.elastic(u / 0.8)}) rotate(-2deg)`,
            }}
          >
            {def.text}
          </div>
        </div>
      );
    case 'stamp': {
      const k = ease.in(u / 0.16);
      return (
        <div style={box}>
          <div
            style={{
              ...base,
              fontSize: fit(98 * z, wide),
              color: c,
              border: `11px solid ${c}`,
              borderRadius: 18,
              padding: '10px 34px 14px',
              background: 'rgba(255,255,255,.88)',
              transform: `rotate(-8deg) scale(${3 - 2 * k})`,
              opacity: clamp(u / 0.08),
            }}
          >
            {def.text.toUpperCase()}
          </div>
        </div>
      );
    }
    case 'marker':
      return (
        <div style={box}>
          <div style={{ ...base, position: 'relative', padding: '4px 22px 10px', fontSize: fit(92 * z, wide) }}>
            <div
              style={{
                position: 'absolute',
                left: 0,
                bottom: 4,
                height: '62%',
                width: `${100 * ease.inOut(u / 0.5)}%`,
                background: c,
                borderRadius: 12,
                transform: 'rotate(-1deg)',
              }}
            />
            <span style={{ position: 'relative' }}>{def.text}</span>
          </div>
        </div>
      );
    case 'strike':
      return (
        <div style={box}>
          <div style={{ ...base, ...halo, position: 'relative', padding: '0 14px' }}>
            {def.text}
            <div
              style={{
                position: 'absolute',
                left: 0,
                top: '50%',
                height: 15,
                width: `${100 * ease.inOut((u - 0.7) / 0.35)}%`,
                background: COLORS.red,
                borderRadius: 8,
                transform: 'rotate(-3deg)',
              }}
            />
          </div>
        </div>
      );
    case 'note':
      return (
        <div style={box}>
          <div
            style={{
              fontFamily: HAND,
              color: I,
              fontSize: fit(56 * z, wide),
              background: '#FFF6C9',
              border: `5px solid ${I}`,
              borderRadius: 10,
              padding: '12px 28px',
              transform: `rotate(-2deg) scale(${ease.back(u / 0.3)})`,
            }}
          >
            {def.text}
          </div>
        </div>
      );
    default:
      return (
        <div style={box}>
          <div
            style={{
              ...base,
              fontSize: fit(76 * z, wide),
              background: '#fff',
              border: `6px solid ${I}`,
              borderRadius: 20,
              padding: '6px 34px 12px',
              boxShadow: `8px 9px 0 ${c}`,
              transform: `scale(${ease.back(u / 0.32)}) rotate(${Math.sin(u * 1.6) * 0.7}deg)`,
            }}
          >
            {def.text}
          </div>
        </div>
      );
  }
};

/** Word-by-word subtitles burned into the picture. */
export const Subtitles: React.FC<{ R: ResolvedScene; t: number }> = ({ R, t }) => {
  const { subtitles, format } = R.settings;
  if (!subtitles.show) return null;
  const chunk = subtitleCards(R).find((c) => t >= c.s - 0.05 && t < c.e);
  if (!chunk) return null;
  const short = format === 'short',
    size = (chunk.opening ? (short ? 116 : 88) : short ? 92 : 60) * subtitles.scale,
    k = ease.back((t - chunk.s + 0.05) / 0.16, 1.6);
  return (
    <div
      style={{
        position: 'absolute',
        left: R.stage.W * 0.05,
        width: R.stage.W * 0.9,
        [short ? 'top' : 'bottom']: short ? (chunk.opening ? 1400 : 1450) : chunk.opening ? 32 : 40,
        display: 'flex',
        flexWrap: 'wrap',
        justifyContent: 'center',
        alignItems: 'center',
        gap: `0 ${size * 0.06}px`,
        transform: `scale(${0.93 + 0.07 * k})`,
        lineHeight: 1.14,
      }}
    >
      {chunk.words.map((w, i) => {
        const on = t >= w.s - 0.03 && t < (chunk.words[i + 1] ? chunk.words[i + 1].s - 0.03 : w.e + 0.2),
          punch = chunk.punch?.includes(i);
        return (
          <span
            key={i}
            style={{
              fontFamily: DISPLAY,
              fontWeight: 900,
              fontSize: size,
              color: on ? '#fff' : I,
              background: on ? COLORS.orange : punch ? COLORS.yellow : 'rgba(255,255,255,.86)',
              borderRadius: size * 0.2,
              padding: `0 ${size * 0.13}px ${size * 0.06}px`,
              transform: on && short ? 'scale(1.07) rotate(-1.5deg)' : undefined,
            }}
          >
            {short ? w.w.toUpperCase() : w.w}
          </span>
        );
      })}
    </div>
  );
};
