import React from 'react';
import { AbsoluteFill } from 'remotion';
import { COLORS, color } from '../core/catalog';
import type { ThumbnailDef } from '../core/schema';
import { StickmanFigure } from '../characters/Stickman';
import { CAST } from '../core/catalog';
import { poseOf, skeleton } from '../characters/poses';
import { faceOf, pushFace } from '../characters/faces';
import type { CharState } from '../animation-engine/world';
import { PropArtwork } from '../components/Props';
import { DISPLAY } from '../components/theme';

const I = COLORS.ink;
const freeze = (
  cast: string,
  pose: string,
  expression: string,
  o: {
    x: number;
    y: number;
    scale: number;
    facing?: number;
    costume?: string;
    lookX?: number;
    lookY?: number;
    aim?: { x: number; y: number };
  },
): CharState => {
  const build = (CAST[cast] ?? CAST.stix).build,
    p = poseOf(pose, { t: 0.42, dur: 2, phase: 1, build, seed: 1, aim: o.aim }, 1.15),
    face = pushFace(faceOf(expression), 1.25);
  face.lookX = o.lookX ?? 2;
  face.lookY = o.lookY ?? 0;
  return {
    visible: true,
    x: o.x,
    y: o.y,
    facing: o.facing ?? 1,
    pose: p,
    sk: skeleton(p, build),
    face,
    scale: o.scale,
    costume: o.costume ?? 'none',
    costumeT: 99,
    squash: 1,
    moving: false,
    action: pose,
  };
};
const Sticker: React.FC<{ id: string }> = ({ id }) => (
  <filter id={id} x="-30%" y="-30%" width="160%" height="160%">
    <feMorphology in="SourceAlpha" operator="dilate" radius="9" result="d" />
    <feFlood floodColor="#fff" />
    <feComposite in2="d" operator="in" result="o" />
    <feDropShadow in="o" dx="0" dy="9" stdDeviation="7" floodColor="#000" floodOpacity="0.28" result="s" />
    <feMerge>
      <feMergeNode in="s" />
      <feMergeNode in="SourceGraphic" />
    </feMerge>
  </filter>
);

export const Thumbnail: React.FC<{ def: ThumbnailDef; W: number; H: number }> = ({ def, W, H }) => {
  const tall = H > W,
    bg = color(def.background, 'yellow'),
    u = (tall ? W * 1.62 : W) / 1280;
  const words = def.headline.toUpperCase().split(/\s+/),
    hl = (def.highlight ?? '').toUpperCase().split(/\s+/);
  const Prop: React.FC<{ type: string; label?: string; x: number; y: number; s: number; rot?: number }> = ({
    type,
    label,
    x,
    y,
    s,
    rot = 0,
  }) => (
    <g transform={`translate(${x} ${y}) rotate(${rot}) scale(${s})`} filter="url(#st)">
      <PropArtwork type={type} label={label} t={0.6} fill={0.15} />
    </g>
  );
  const versus = def.layout === 'versus',
    tiny = def.layout === 'tiny-vs-huge';
  const textBox: React.CSSProperties = tall
    ? { left: W * 0.05, width: W * 0.9, top: H * 0.09, textAlign: 'center', justifyContent: 'center' }
    : versus
      ? { left: W * 0.04, width: W * 0.92, top: H * 0.035, textAlign: 'center', justifyContent: 'center' }
      : { left: W * 0.04, width: W * (tiny ? 0.44 : 0.5), top: H * 0.08, height: H * 0.84, alignContent: 'center' };
  const boxW = tall ? W * 0.9 : versus ? W * 0.92 : W * (tiny ? 0.44 : 0.5),
    longest = Math.max(...words.map((w) => w.length));
  const size = Math.min(
    boxW / (longest * 0.5),
    versus && !tall
      ? (boxW * 1.02) / Math.max(1, def.headline.length * 0.47)
      : tall
        ? 300
        : (H * 0.86) / Math.ceil(words.length * (longest > 7 ? 1 : 0.72)) / 0.92,
    tall ? (versus ? 205 : 300) : 250 * u,
  );
  return (
    <AbsoluteFill style={{ background: bg, overflow: 'hidden' }}>
      <svg width={W} height={H} style={{ position: 'absolute' }}>
        <Sticker id="st" />
        <g transform={`translate(${tall ? W / 2 : W * 0.72} ${H * 0.62})`}>
          {Array.from({ length: 18 }, (_, i) => (
            <path
              key={i}
              transform={`rotate(${i * 20})`}
              d={`M0 0L${-H * 0.17} ${-H * 1.6}H${H * 0.17}z`}
              fill="#fff"
              opacity={i % 2 ? 0.3 : 0}
            />
          ))}
        </g>
        {versus && (
          <>
            <path d={`M${W * 0.53} 0H${W}V${H}H${W * 0.45}z`} fill="#fff" opacity={0.75} />
            <path d={`M${W * 0.53} 0L${W * 0.45} ${H}`} stroke={I} strokeWidth={12} />
          </>
        )}
        {versus ? (
          tall ? (
            <>
              <Prop type={def.prop} label={def.propLabel} x={W * 0.24} y={H * 0.64} s={2.7 * u} rot={-5} />
              <Prop
                type={def.prop2 ?? 'question'}
                label={def.prop2Label}
                x={W * 0.77}
                y={H * 0.64}
                s={2.7 * u}
                rot={5}
              />
              <g filter="url(#st)">
                <StickmanFigure
                  cast={def.cast}
                  state={freeze(def.cast, def.pose, def.expression, {
                    x: W * 0.5,
                    y: H * 0.95,
                    scale: 1.7 * u,
                    costume: def.costume,
                  })}
                  t={0.5}
                />
              </g>
            </>
          ) : (
            <>
              <Prop type={def.prop} label={def.propLabel} x={W * 0.19} y={H * 0.88} s={3.5 * u} rot={-5} />
              <Prop
                type={def.prop2 ?? 'question'}
                label={def.prop2Label}
                x={W * 0.82}
                y={H * 0.88}
                s={3.5 * u}
                rot={5}
              />
              <g filter="url(#st)">
                <StickmanFigure
                  cast={def.cast}
                  state={freeze(def.cast, def.pose, def.expression, {
                    x: W * 0.5,
                    y: H * 1.02,
                    scale: 1.52 * u,
                    costume: def.costume,
                  })}
                  t={0.5}
                />
              </g>
            </>
          )
        ) : tiny ? (
          <>
            <Prop
              type={def.prop}
              label={def.propLabel}
              x={tall ? W * 0.55 : W * 0.73}
              y={H * 0.93}
              s={(tall ? 5.3 : 5.9) * u}
              rot={3}
            />
            <g filter="url(#st)">
              <StickmanFigure
                cast={def.cast}
                state={freeze(def.cast, def.pose, def.expression, {
                  x: tall ? W * 0.17 : W * 0.44,
                  y: H * 0.95,
                  scale: 0.85 * u,
                  lookX: 6,
                  lookY: -5,
                  costume: def.costume,
                })}
                t={0.5}
              />
            </g>
          </>
        ) : def.layout === 'point' ? (
          <>
            <Prop
              type={def.prop}
              label={def.propLabel}
              x={tall ? W * 0.72 : W * 0.85}
              y={H * (tall ? 0.6 : 0.6)}
              s={3.3 * u}
              rot={6}
            />
            <g filter="url(#st)">
              <StickmanFigure
                cast={def.cast}
                state={freeze(def.cast, 'point', def.expression, {
                  x: tall ? W * 0.34 : W * 0.61,
                  y: H * 1.12,
                  scale: 2.35 * u,
                  lookX: 7,
                  lookY: -3,
                  aim: { x: 80, y: -75 },
                  costume: def.costume,
                })}
                t={0.5}
              />
            </g>
          </>
        ) : (
          <>
            <g filter="url(#st)">
              <StickmanFigure
                cast={def.cast}
                state={freeze(def.cast, def.pose, def.expression, {
                  x: tall ? W * 0.45 : W * 0.72,
                  y: H * (tall ? 1.18 : 1.47),
                  scale: (tall ? 3.3 : 3.15) * u,
                  costume: def.costume,
                  lookX: 4,
                })}
                t={0.5}
              />
            </g>
            <Prop
              type={def.prop}
              label={def.propLabel}
              x={tall ? W * 0.8 : W * 0.9}
              y={H * (tall ? 0.52 : 0.42)}
              s={2.1 * u}
              rot={12}
            />
          </>
        )}
      </svg>
      <div
        style={{
          position: 'absolute',
          display: 'flex',
          flexWrap: 'wrap',
          gap: `0 ${size * 0.17}px`,
          lineHeight: 0.95,
          ...textBox,
        }}
      >
        {words.map((w, i) => {
          const on = hl.includes(w.replace(/[^A-Z0-9$%]/g, '')) || hl.includes(w);
          return (
            <span
              key={i}
              style={{
                fontFamily: DISPLAY,
                fontWeight: 900,
                fontSize: size,
                color: on ? '#fff' : I,
                WebkitTextStroke: `${size * 0.13}px ${on ? COLORS.red : '#fff'}`,
                paintOrder: 'stroke fill',
                transform: `rotate(${i % 2 ? 1.5 : -1.5}deg)`,
              }}
            >
              {w}
            </span>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};
