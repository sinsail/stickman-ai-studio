/** The prop library. Every prop is drawn in a 100-unit box: x -50..50, y -100 (top) .. 0 (floor). */
import React from 'react';
import { COLORS, color as col } from '../core/catalog';
import type { Shape } from '../core/schema';

const I = COLORS.ink,
  Wh = '#fff',
  { yellow: Y, red: R, blue: B, green: Gr, orange: O, purple: Pu, gray: Gy, teal: Te, pink: Pk } = COLORS;
export interface PropArt {
  c: string;
  label?: string;
  fill?: number;
  t: number;
  shapes?: Shape[];
}
type Draw = (a: PropArt) => React.ReactNode;
/** Label that always fits its box. */
const L: React.FC<{ s?: string; x?: number; y: number; w: number; size?: number; fill?: string; bold?: boolean }> = ({
  s,
  x = 0,
  y,
  w,
  size = 18,
  fill = I,
  bold = true,
}) => {
  if (!s) return null;
  const words = s.split(' ');
  const lines: string[] = [];
  const max = Math.max(5, Math.floor(w / (size * 0.46)));
  if (s.length > max && words.length > 1) {
    let cur = '';
    for (const q of words) {
      if (cur && (cur + ' ' + q).length > max) {
        lines.push(cur);
        cur = q;
      } else cur = cur ? `${cur} ${q}` : q;
    }
    lines.push(cur);
  } else lines.push(s);
  const longest = Math.max(...lines.map((q) => q.length)),
    fs = Math.min(size, w / (longest * 0.47), (size * 2.3) / lines.length);
  return (
    <text
      textAnchor="middle"
      fontFamily={bold ? 'Londrina' : 'Patrick'}
      fontWeight={bold ? 900 : 400}
      fontSize={fs}
      fill={fill}
      stroke="none"
    >
      {lines.map((q, i) => (
        <tspan key={i} x={x} y={y + (i - (lines.length - 1) / 2) * fs * 1.02 + fs * 0.34}>
          {q}
        </tspan>
      ))}
    </text>
  );
};
const eyes = (x: number, y: number, g = 7, r = 2.6) => (
  <g fill={I} stroke="none">
    <circle cx={x - g} cy={y} r={r} />
    <circle cx={x + g} cy={y} r={r} />
  </g>
);
const smile = (x: number, y: number, w = 5) => <path d={`M${x - w} ${y}q${w} ${w} ${2 * w} 0`} fill="none" />;
const wheel = (x: number, r: number, t: number) => (
  <g transform={`translate(${x} ${-r}) rotate(${t * 60})`}>
    <circle r={r} fill="#3A3A42" />
    <circle r={r * 0.42} fill={Wh} />
    <path d={`M0 ${-r * 0.8}V${-r * 0.5}`} stroke={Wh} strokeWidth={2} />
  </g>
);
const star = (r: number, q = 0.45, n = 5) =>
  Array.from({ length: n * 2 }, (_, i) => {
    const a = (i * Math.PI) / n - Math.PI / 2,
      k = i % 2 ? r * q : r;
    return `${i ? 'L' : 'M'}${(Math.cos(a) * k).toFixed(1)} ${(Math.sin(a) * k).toFixed(1)}`;
  }).join('') + 'Z';
const f1 = (v?: number, d = 0.7) => Math.min(1, Math.max(0, v ?? d));

export const PROPS: Record<string, Draw> = {
  box: ({ c, label }) => (
    <>
      <path d="M-42 -66h84v66h-84z" fill={c} />
      <path d="M-42 -66l12 -16h60l12 16z" fill={c} />
      <path d="M-9 -82h18l2 16v18h-22v-18z" fill="#FFF3D6" />
      <L s={label} y={-24} w={74} />
    </>
  ),
  truck: ({ c, t, label }) => (
    <>
      <path d="M-50 -76h60v60h-60z" fill={c} />
      <path d="M10 -56h22l16 20v20h-38z" fill={Wh} />
      <path d="M17 -49h13l10 14h-23z" fill="#BFE6FF" />
      <L s={label} x={-20} y={-46} w={52} fill={Wh} />
      {wheel(-30, 12, t)}
      {wheel(28, 12, t)}
    </>
  ),
  car: ({ c, t }) => (
    <>
      <path d="M-50 -14v-20q2 -8 14 -9l12 -20q4 -5 10 -5h20q7 0 11 5l13 20q18 2 19 12v17z" fill={c} />
      <path d="M-18 -44l8 -15h10v15zM6 -59h9l10 15h-19z" fill="#BFE6FF" />
      {wheel(-28, 12, t)}
      {wheel(28, 12, t)}
    </>
  ),
  rocket: ({ c, t }) => (
    <>
      <path d={`M-10 -18Q0 ${10 + Math.sin(t * 40) * 8} 10 -18z`} fill={Y} />
      <path d="M-14 -40l-14 18v12l16 -8zM14 -40l14 18v12l-16 -8z" fill={c} />
      <path d="M0 -100Q22 -72 14 -18h-28Q-22 -72 0 -100z" fill={Wh} />
      <path d="M0 -100Q12 -86 15 -70h-30Q-12 -86 0 -100z" fill={c} />
      <circle cy={-54} r={8} fill="#BFE6FF" />
    </>
  ),
  plane: ({ c }) => (
    <>
      <path d="M-48 -52L48 -88L10 -12L-6 -40z" fill={Wh} />
      <path d="M48 -88L-6 -40L-10 -16L4 -29" fill={c} />
    </>
  ),
  bike: ({ c, t }) => (
    <g fill="none">
      {[-28, 28].map((x) => (
        <g key={x} transform={`translate(${x} -20) rotate(${t * 60})`}>
          <circle r={19} />
          <path d="M-19 0h38M0 -19v38" strokeWidth={1.5} />
        </g>
      ))}
      <path
        d="M-28 -20l16 -30h28l12 30M-12 -50l14 30l14 -30M-28 -20h30M-18 -56h12M16 -50l-3 -11h13"
        stroke={c}
        strokeWidth={5}
      />
    </g>
  ),
  boat: ({ c, t }) => (
    <g transform={`rotate(${Math.sin(t * 2) * 4})`}>
      <path d="M-48 -26h96q-8 26 -24 26h-48q-16 0 -24 -26z" fill={c} />
      <path d="M0 -26v-72" />
      <path d="M4 -94q38 26 34 58h-34zM-4 -84q-26 22 -26 48h26z" fill={Wh} />
    </g>
  ),
  computer: ({ c, label, t }) => (
    <>
      <path d="M-48 -92h96v64h-96z" fill={Wh} />
      <path d="M-41 -85h82v50h-82z" fill={label ? '#15202B' : c} />
      {label ? (
        <L s={label} y={-60} w={74} fill={Wh} size={20} />
      ) : (
        <g>
          {eyes(0, -64, 13, 4)}
          {smile(0, -52, 8)}
        </g>
      )}
      {label && <path d={`M-34 -41h${10 + ((t * 30) % 50)}`} stroke={c} strokeWidth={3} />}
      <path d="M-9 -28h18l4 20h-26z" fill={Gy} />
      <path d="M-30 -8h60v8h-60z" fill={Wh} />
    </>
  ),
  laptop: ({ c, label, t }) => (
    <>
      <path d="M-38 -72h76v52h-76z" fill={Wh} />
      <path d="M-32 -66h64v40h-64z" fill={label ? '#15202B' : c} />
      {label ? (
        <L s={label} y={-46} w={58} fill={Wh} />
      ) : (
        <path d={`M-24 -56h${18 + Math.sin(t * 5) * 6}M-24 -47h34M-24 -38h${24 + Math.cos(t * 4) * 8}`} stroke={Wh} />
      )}
      <path d="M-50 -20h100l-5 14h-90z" fill={Gy} />
    </>
  ),
  phone: ({ c, label, t }) => (
    <>
      <rect x={-25} y={-98} width={50} height={96} rx={9} fill="#2B2B33" />
      <rect x={-20} y={-90} width={40} height={76} rx={3} fill={label ? Wh : c} />
      {label ? (
        <L s={label} y={-54} w={36} size={15} />
      ) : (
        <g stroke={Wh}>
          <path d={`M-12 -78h24M-12 -68h${12 + Math.sin(t * 4) * 8}M-12 -58h20`} />
        </g>
      )}
      <circle cy={-8} r={3} fill={Wh} strokeWidth={1} />
    </>
  ),
  server: ({ c, t, label }) => (
    <>
      <rect x={-32} y={-100} width={64} height={98} rx={5} fill="#3B4252" />
      {[0, 1, 2, 3].map((i) => (
        <g key={i}>
          <rect x={-26} y={-94 + i * 23} width={52} height={17} rx={3} fill="#232936" strokeWidth={2} />
          {[0, 1, 2].map((j) => (
            <circle
              key={j}
              cx={-18 + j * 9}
              cy={-85.5 + i * 23}
              r={2.8}
              stroke="none"
              fill={Math.sin(t * (7 + j * 3) + i * 2 + j) > 0 ? c : '#4B5568'}
            />
          ))}
          <path d={`M8 ${-85.5 + i * 23}h13`} stroke={Gy} strokeWidth={2} />
        </g>
      ))}
      <L s={label} y={-110} w={80} />
    </>
  ),
  chip: ({ c, label }) => (
    <>
      <path d="M-26 -84v-10M-9 -84v-10M9 -84v-10M26 -84v-10M-26 -16v10M-9 -16v10M9 -16v10M26 -16v10M-36 -76h-10M-36 -59h-10M-36 -41h-10M-36 -24h-10M36 -76h10M36 -59h10M36 -41h10M36 -24h10" />
      <rect x={-36} y={-86} width={72} height={72} rx={6} fill="#2F3542" />
      <rect x={-22} y={-72} width={44} height={44} rx={4} fill={c} />
      <L s={label ?? 'AI'} y={-50} w={40} fill={Wh} />
    </>
  ),
  robot: ({ c, t }) => (
    <>
      <path d={`M0 -84v-10`} />
      <circle cy={-96} r={4} fill={Math.sin(t * 8) > 0 ? R : Y} />
      <rect x={-26} y={-84} width={52} height={36} rx={9} fill={Wh} />
      {eyes(0, -67, 11, 4.5)}
      {smile(0, -58, 7)}
      <rect x={-20} y={-46} width={40} height={30} rx={6} fill={c} />
      <path d={`M-20 -38l-16 ${Math.sin(t * 6) * 8}M20 -38l16 ${-Math.sin(t * 6) * 8}`} strokeWidth={6} />
      <path d="M-10 -16v15M10 -16v15" strokeWidth={7} />
    </>
  ),
  camera: ({ c }) => (
    <>
      <path d="M-42 -66h20l8 -13h28l8 13h20v56h-84z" fill={c} />
      <circle cy={-38} r={20} fill={Wh} />
      <circle cy={-38} r={12} fill="#26323F" />
      <circle cx={-4} cy={-42} r={3.5} fill={Wh} stroke="none" />
    </>
  ),
  tv: ({ c, label }) => (
    <>
      <path d="M-18 -96L0 -76L20 -98" fill="none" />
      <rect x={-48} y={-76} width={96} height={66} rx={9} fill={c} />
      <rect x={-40} y={-68} width={64} height={50} rx={7} fill={Wh} />
      <L s={label} x={-8} y={-43} w={56} />
      <circle cx={36} cy={-56} r={4.5} fill={Wh} />
      <circle cx={36} cy={-40} r={4.5} fill={Wh} />
      <path d="M-28 -10l-5 10M28 -10l5 10" />
    </>
  ),
  datablock: ({ c, label, t }) => (
    <>
      <path d="M-36 -62L0 -80L36 -62L0 -44z" fill={Wh} />
      <path d="M-36 -62L0 -44V-2L-36 -20z" fill={c} />
      <path d="M36 -62L0 -44V-2L36 -20z" fill={c} />
      <path d="M36 -62L0 -44V-2L36 -20z" fill="#000" opacity={0.18} stroke="none" />
      {label ? (
        <L s={label} y={-62} w={48} size={13} />
      ) : (
        <g stroke="none" fill={Wh} fontFamily="Londrina" fontWeight={900} fontSize={13}>
          <text x={-28} y={-28} transform="skewY(0)">
            {Math.floor(t * 4) % 2 ? '01' : '10'}
          </text>
          <text x={12} y={-28}>
            {Math.floor(t * 4) % 2 ? '10' : '01'}
          </text>
        </g>
      )}
    </>
  ),
  token: ({ c, label }) => {
    const w = Math.max(50, (label ?? 'word').length * 13 + 18);
    return (
      <>
        <rect x={-w / 2} y={-46} width={w} height={44} rx={9} fill={c} />
        <rect x={-w / 2 + 5} y={-41} width={w - 10} height={30} rx={6} fill={Wh} strokeWidth={0} />
        <L s={label ?? 'word'} y={-26} w={w - 12} size={25} />
      </>
    );
  },
  card: ({ c, label }) => (
    <>
      <rect x={-46} y={-66} width={92} height={62} rx={7} fill={Wh} />
      <path d="M-46 -52v-7q0 -7 7 -7h78q7 0 7 7v7z" fill={c} />
      <L s={label} y={-27} w={84} size={21} />
    </>
  ),
  sign: ({ c, label }) => (
    <>
      <path d="M-5 -40h10v40h-10z" fill="#A9774A" />
      <rect x={-48} y={-88} width={96} height={48} rx={5} fill={c} />
      <L s={label ?? '?'} y={-64} w={86} size={23} fill={Wh} />
    </>
  ),
  document: ({ c, label }) => (
    <>
      <path d="M-32 -96h46l18 18v76h-64z" fill={Wh} />
      <path d="M14 -96v18h18" fill={c} />
      <L s={label} y={-68} w={50} size={14} />
      <path d="M-22 -48h44M-22 -36h44M-22 -24h30" stroke={Gy} />
    </>
  ),
  book: ({ c, label }) => (
    <>
      <path d="M-34 -92h62q6 0 6 6v78h-62q-8 0 -8 -8v-68q0 -8 2 -8z" fill={c} />
      <path d="M-26 -8q-9 0 -9 -7t9 -7h60v14z" fill={Wh} />
      <L s={label} y={-60} w={54} fill={Wh} />
    </>
  ),
  books: ({ c }) => (
    <>
      <rect x={-44} y={-20} width={86} height={20} rx={3} fill={c} />
      <rect x={-36} y={-40} width={80} height={20} rx={3} fill={B} />
      <rect x={-42} y={-60} width={74} height={20} rx={3} fill={Y} />
      <rect x={-30} y={-80} width={68} height={20} rx={3} fill={Gr} />
      <path d="M-30 -12h20M-22 -32h20M-28 -52h20M-16 -72h20" stroke={Wh} />
    </>
  ),
  envelope: ({ c }) => (
    <>
      <path d="M-46 -68h92v62h-92z" fill={Wh} />
      <path d="M-46 -68L0 -30L46 -68" fill={c} />
    </>
  ),
  map: ({ c }) => (
    <>
      <path d="M-46 -76l30 10l32 -10l30 10v64l-30 -10l-32 10l-30 -10z" fill="#FFF3D6" />
      <path d="M-16 -66v64M16 -76v64" strokeWidth={2} />
      <path d="M-36 -26q16 -22 30 -10t34 -18" fill="none" stroke={c} strokeDasharray="6 5" />
      <path d="M24 -60l10 10M34 -60l-10 10" stroke={R} />
    </>
  ),
  chart: ({ c, t }) => (
    <>
      <path d="M-38 0L-28 -96M38 0L28 -96" />
      <path d="M-46 -92h92v66h-92z" fill={Wh} />
      <path d={`M-38 -36l20 -14l14 8l18 -${20 + Math.sin(t * 2) * 3}l20 -10`} fill="none" stroke={c} strokeWidth={5} />
    </>
  ),
  calendar: ({ c, label }) => (
    <>
      <rect x={-42} y={-86} width={84} height={82} rx={7} fill={Wh} />
      <path d="M-42 -62v-17q0 -7 7 -7h70q7 0 7 7v17z" fill={c} />
      <path d="M-22 -94v16M22 -94v16" strokeWidth={6} />
      <L s={label ?? '31'} y={-32} w={70} size={36} />
    </>
  ),
  newspaper: ({ label }) => (
    <>
      <path d="M-46 -84h92v82h-92z" fill={Wh} />
      <L s={label ?? 'NEWS'} y={-68} w={82} size={24} />
      <path d="M-38 -52h76" />
      <path d="M-38 -44h32v32h-32z" fill={Gy} />
      <path d="M2 -42h36M2 -33h36M2 -24h36M2 -15h26" strokeWidth={2.5} />
    </>
  ),
  brain: ({ c, t }) => (
    <g transform={`translate(0 -48) scale(${1 + Math.sin(t * 4) * 0.02})`}>
      <path
        d="M-2 -38C-14 -48 -32 -40 -32 -27C-48 -24 -50 -4 -40 2C-46 18 -30 30 -20 26C-14 38 -4 36 -1 30C4 38 16 36 20 27C34 30 46 16 40 3C50 -4 48 -24 32 -27C32 -40 12 -48 -2 -38z"
        fill={c === O ? Pk : c}
      />
      <path
        d="M-1 -36v64M-32 -26q12 0 12 11M-40 2q12 -6 19 3M-20 26q-2 -10 8 -13M32 -26q-12 0 -13 11M40 3q-12 -6 -19 3M20 26q2 -10 -8 -13"
        fill="none"
        strokeWidth={3}
      />
    </g>
  ),
  bulb: ({ c, fill, t }) => {
    const on = fill ?? 1;
    return (
      <>
        <g stroke={Y} strokeWidth={5} opacity={on}>
          {[-70, -35, 0, 35, 70].map((a) => (
            <path key={a} transform={`translate(0 -58) rotate(${a})`} d={`M0 -46v${-9 - Math.sin(t * 9) * 3}`} />
          ))}
        </g>
        <path
          d="M-15 -26C-15 -42 -34 -44 -34 -64a34 32 0 0 1 68 0C34 -44 15 -42 15 -26z"
          fill={on > 0.4 ? (c === O ? Y : c) : Wh}
        />
        <path d="M-8 -28l-4 -26l8 7l4 -7l4 7l8 -7l-4 26" fill="none" strokeWidth={2.5} />
        <path d="M-13 -26h26v14h-26zM-7 -12h14v7h-14z" fill={Gy} />
      </>
    );
  },
  gear: ({ c, t }) => (
    <g transform={`translate(0 -46) rotate(${t * 50})`}>
      {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
        <path key={a} transform={`rotate(${a})`} d="M-8 -30l2 -15h12l2 15z" fill={c} />
      ))}
      <circle r={32} fill={c} />
      <circle r={12} fill={Wh} />
    </g>
  ),
  magnifier: ({ c }) => (
    <>
      <path d="M14 -40L42 -8" strokeWidth={15} />
      <path d="M18 -36L41 -9" stroke={c} strokeWidth={8} />
      <circle cx={-8} cy={-62} r={32} fill="rgba(191,230,255,.45)" strokeWidth={7} />
      <path d="M-28 -66q4 -17 19 -18" stroke={Wh} strokeWidth={5} fill="none" />
    </>
  ),
  key: ({ c }) => (
    <g fill={c === O ? Y : c}>
      <path d="M-2 -56h50v12h-8v12h-10v-12h-8v9h-9v-9h-15z" />
      <circle cx={-24} cy={-50} r={22} />
      <circle cx={-24} cy={-50} r={8} fill={Wh} />
    </g>
  ),
  lock: ({ c, fill }) => (
    <>
      <path
        d={(fill ?? 0) > 0.5 ? 'M-20 -54v-18a20 20 0 0 1 38 -8' : 'M-20 -54v-16a20 20 0 0 1 40 0v16'}
        fill="none"
        strokeWidth={9}
      />
      <rect x={-34} y={-56} width={68} height={54} rx={8} fill={c === O ? Y : c} />
      <circle cy={-34} r={7} fill={I} />
      <path d="M0 -34v17" strokeWidth={6} />
    </>
  ),
  shield: ({ c }) => (
    <>
      <path d="M0 -98l38 13v34q0 34 -38 49q-38 -15 -38 -49v-34z" fill={c} />
      <path d="M-16 -52l12 13l22 -25" fill="none" stroke={Wh} strokeWidth={9} />
    </>
  ),
  magnet: ({ t }) => (
    <g fill="none">
      <path d="M-26 -8v-38a26 28 0 0 1 52 0v38" stroke={I} strokeWidth={24} />
      <path d="M-26 -26v-20a26 28 0 0 1 52 0v20" stroke={R} strokeWidth={17} />
      <path d="M-26 -11v14M26 -11v14" stroke={Wh} strokeWidth={17} strokeLinecap="butt" transform="translate(0 -8)" />
      <g stroke={Y}>
        <path d={`M-8 ${2 - Math.sin(t * 9) * 3}l4 -8l5 6l4 -8`} />
      </g>
    </g>
  ),
  puzzle: ({ c }) => (
    <path
      d="M-38 -76h26c-9 -19 25 -19 16 0h26v26c19 -9 19 25 0 16v28h-26c9 -17 -25 -17 -16 0h-26v-28c-17 9 -17 -25 0 -16z"
      fill={c}
    />
  ),
  target: () => (
    <>
      <path d="M-24 0L-10 -20M24 0L10 -20" strokeWidth={6} />
      <circle cy={-54} r={44} fill={Wh} />
      <circle cy={-54} r={32} fill={R} />
      <circle cy={-54} r={20} fill={Wh} />
      <circle cy={-54} r={9} fill={R} />
    </>
  ),
  trophy: ({ c }) => (
    <g fill={c === O ? Y : c}>
      <path d="M-26 -84c-26 -4 -22 34 6 36M26 -84c26 -4 22 34 -6 36" fill="none" strokeWidth={6} />
      <path d="M-28 -94h56c0 40 -10 52 -22 56v14h-12v-14c-12 -4 -22 -16 -22 -56z" />
      <path d="M-22 -24h44v22h-44z" fill="#A9774A" />
      <path d={star(11)} transform="translate(0 -70)" fill={Wh} strokeWidth={2} />
    </g>
  ),
  medal: ({ c }) => (
    <>
      <path d="M-24 -98l16 40h16l16 -40h-15l-9 24l-9 -24z" fill={B} />
      <circle cy={-32} r={28} fill={c === O ? Y : c} />
      <L s="1" y={-32} w={30} size={36} />
    </>
  ),
  crown: ({ c }) => (
    <g fill={c === O ? Y : c}>
      <path d="M-44 -14l-6 -56l27 24l23 -38l23 38l27 -24l-6 56z" />
      <circle cy={-32} r={6} fill={R} />
      <circle cx={-24} cy={-30} r={4.5} fill={B} />
      <circle cx={24} cy={-30} r={4.5} fill={B} />
    </g>
  ),
  flag: ({ c, t, label }) => (
    <>
      <path d="M-34 0v-98" strokeWidth={7} />
      <path
        d={`M-31 -96q20 ${-10 + Math.sin(t * 5) * 5} 38 0t40 0v42q-20 ${8 + Math.sin(t * 5) * 5} -40 0t-38 0z`}
        fill={c}
      />
      <L s={label} x={8} y={-73} w={66} fill={Wh} />
    </>
  ),
  coin: ({ c, t, label }) => (
    <g transform={`translate(0 -42) scale(${0.35 + 0.65 * Math.abs(Math.cos(t * 1.6))} 1)`}>
      <circle r={39} fill={c === O ? Y : c} />
      <circle r={29} fill="none" strokeWidth={2.5} />
      <L s={label ?? '$'} y={0} w={50} size={44} />
    </g>
  ),
  money: ({ c, label }) => (
    <>
      {[0, 1, 2].map((i) => (
        <g key={i} transform={`translate(${i * 3 - 3} ${-i * 15})`}>
          <rect x={-46} y={-28} width={92} height={26} rx={3} fill={c === O ? Gr : c} />
        </g>
      ))}
      <g transform="translate(3 -44)">
        <path d="M-46 -14l12 -20h80l-12 20z" fill="#8FE0B4" />
        <L s={label ?? '$'} y={-24} w={40} size={18} />
      </g>
    </>
  ),
  moneybag: ({ c, label }) => (
    <>
      <path d="M-13 -74C-52 -46 -52 -2 -30 -2h60C52 -2 52 -46 13 -74z" fill={c === O ? '#D8A65F' : c} />
      <path d="M-15 -76l-9 -18q24 9 48 0l-9 18z" fill={c === O ? '#D8A65F' : c} />
      <path d="M-17 -74h34" strokeWidth={7} />
      <L s={label ?? '$'} y={-32} w={60} size={42} />
    </>
  ),
  piggybank: ({ c }) => (
    <g fill={c === O ? Pk : c}>
      <path d="M-24 -14v14h12v-12M14 -14v14h12v-16" />
      <ellipse cx={0} cy={-42} rx={42} ry={32} />
      <ellipse cx={42} cy={-40} rx={9} ry={12} />
      <path d="M18 -70l4 -16l14 12z" />
      <circle cx={24} cy={-50} r={3} fill={I} stroke="none" />
      <path d="M-12 -72h20" strokeWidth={6} />
      <path d="M-42 -48q-12 -4 -8 -14" fill="none" />
    </g>
  ),
  bank: ({ c }) => (
    <>
      <path d="M-48 -62L0 -96L48 -62z" fill={c} />
      <circle cy={-74} r={7} fill={Y} />
      <path d="M-40 -62h80v8h-80zM-46 -10h92v10h-92z" fill={Wh} />
      {[-32, -11, 11, 32].map((x) => (
        <rect key={x} x={x - 6} y={-54} width={12} height={44} fill={Wh} />
      ))}
    </>
  ),
  shop: ({ c, label }) => (
    <>
      <rect x={-42} y={-58} width={84} height={58} fill={Wh} />
      <path d="M-14 0v-34h26v34zM20 -34h14v16h-14zM-36 -34h14v16h-14z" fill="#BFE6FF" />
      <path
        d="M-48 -58l7 -24h82l7 24q-8 12 -16 0q-8 12 -16 0q-8 12 -16 0q-8 12 -16 0q-8 12 -16 0q-8 12 -16 0z"
        fill={c}
      />
      <rect x={-32} y={-100} width={64} height={20} rx={4} fill={Wh} />
      <L s={label ?? 'SHOP'} y={-90} w={58} size={16} />
    </>
  ),
  house: ({ c }) => (
    <>
      <path d="M-36 -52h72v52h-72z" fill={Wh} />
      <path d="M20 -84v-12h13v26" fill={Gy} />
      <path d="M-48 -48L0 -92L48 -48z" fill={c} />
      <path d="M-9 0v-30h20v30z" fill="#A9774A" />
      <path d="M-29 -40h14v14h-14zM18 -40h13v14h-13z" fill="#BFE6FF" />
    </>
  ),
  factory: ({ c, t }) => (
    <>
      <g fill={Gy} stroke="none" opacity={0.7}>
        {[0, 1, 2].map((i) => {
          const u = (t * 0.5 + i / 3) % 1;
          return <circle key={i} cx={-30 + u * 16} cy={-90 - u * 30} r={5 + u * 8} opacity={1 - u} />;
        })}
      </g>
      <path d="M-38 -40v-48h16v48" fill={Gy} />
      <path d="M-46 0v-40l28 -16v16l28 -16v16l28 -16v56z" fill={c} />
      <path d="M-34 -26h12v12h-12zM-8 -26h12v12h-12zM18 -26h12v12h-12z" fill={Y} />
    </>
  ),
  skyscraper: ({ c }) => (
    <>
      <rect x={-28} y={-100} width={56} height={100} fill={c} />
      {[0, 1, 2, 3, 4].map((r) =>
        [0, 1, 2].map((q) => (
          <rect
            key={`${r}${q}`}
            x={-20 + q * 15}
            y={-92 + r * 17}
            width={10}
            height={10}
            fill={(r * 3 + q) % 4 ? '#BFE6FF' : Y}
            strokeWidth={2}
          />
        )),
      )}
    </>
  ),
  castle: ({ c }) => (
    <>
      <path d="M-46 0v-74h10v9h9v-9h10v34h34v-34h10v9h9v-9h10v74z" fill={c === O ? '#CFD4DD' : c} />
      <path d="M-10 0v-20a10 10 0 0 1 20 0v20z" fill="#5B4636" />
      <path d="M-31 -74v-24l15 7l-15 7" fill={R} />
    </>
  ),
  clock: ({ c, t }) => (
    <>
      <path d="M-22 -8l-7 9M22 -8l7 9" />
      <circle cy={-48} r={44} fill={Wh} />
      <circle cy={-48} r={44} fill="none" stroke={c} strokeWidth={6} />
      <circle cy={-48} r={48} fill="none" strokeWidth={3.5} />
      {[0, 90, 180, 270].map((a) => (
        <path key={a} transform={`translate(0 -48) rotate(${a})`} d="M0 -36v7" />
      ))}
      <g transform={`translate(0 -48) rotate(${t * 200})`}>
        <path d="M0 4v-32" strokeWidth={4} />
      </g>
      <g transform={`translate(0 -48) rotate(${60 + t * 22})`}>
        <path d="M0 3v-20" strokeWidth={6} />
      </g>
      <circle cy={-48} r={4} fill={R} />
    </>
  ),
  hourglass: ({ c, t }) => {
    const u = (t * 0.18) % 1;
    return (
      <>
        <path
          d="M-26 -90c0 30 20 30 20 42s-20 14 -20 42h52c0 -28 -20 -30 -20 -42s20 -12 20 -42z"
          fill="rgba(191,230,255,.4)"
        />
        <path
          d={`M${-22 + u * 14} ${-78 + u * 22}h${44 - u * 28}q-6 ${22 - u * 14} -22 ${26 - u * 18}q-16 -4 -22 -${26 - u * 18}z`}
          fill={c === O ? Y : c}
          stroke="none"
        />
        <path d={`M-20 -8q20 ${-u * 44} 40 0z`} fill={c === O ? Y : c} stroke="none" />
        <path d="M0 -48v36" stroke={Y} strokeWidth={2} />
        <path d="M-32 -96h64v7h-64zM-32 -8h64v7h-64z" fill="#A9774A" />
      </>
    );
  },
  battery: ({ c, fill, label }) => {
    const k = f1(fill);
    return (
      <>
        <rect x={-13} y={-100} width={26} height={9} fill={Gy} />
        <rect x={-28} y={-91} width={56} height={88} rx={8} fill={Wh} />
        <rect
          x={-22}
          y={-9 - 76 * k}
          width={44}
          height={76 * k}
          rx={3}
          fill={k < 0.25 ? R : k < 0.5 ? Y : c === O ? Gr : c}
          stroke="none"
        />
        <L s={label} y={-46} w={46} size={20} />
      </>
    );
  },
  plug: ({ c }) => (
    <>
      <path d="M-12 -78v-20M12 -78v-20" strokeWidth={8} />
      <path d="M-26 -78h52v22q0 22 -26 22t-26 -22z" fill={c} />
      <path d="M0 -34c0 22 28 8 28 22t-30 12" fill="none" strokeWidth={6} />
    </>
  ),
  jar: ({ c, fill, label }) => {
    const k = f1(fill, 0);
    return (
      <>
        <path d="M-30 -80q-6 6 -6 14v54q0 10 10 10h52q10 0 10 -10v-54q0 -8 -6 -14z" fill="rgba(220,240,255,.5)" />
        {k > 0.02 && <path d={`M-32 ${-7 - 62 * k}h64v${54 * k}q0 8 -8 8h-48q-8 0 -8 -8z`} fill={c} stroke="none" />}
        <rect x={-33} y={-95} width={66} height={14} rx={4} fill={Gy} />
        <L s={label} y={-38} w={58} />
      </>
    );
  },
  gauge: ({ fill, t, label }) => {
    const k = f1(fill, 0.2);
    return (
      <>
        <path d="M-46 -10a46 46 0 0 1 92 0z" fill={Wh} />
        <path d="M-37 -14a37 37 0 0 1 24 -31" fill="none" stroke={Gr} strokeWidth={10} />
        <path d="M-11 -46a37 37 0 0 1 24 1" fill="none" stroke={Y} strokeWidth={10} />
        <path d="M14 -44a37 37 0 0 1 23 30" fill="none" stroke={R} strokeWidth={10} />
        <g transform={`translate(0 -12) rotate(${-85 + k * 170 + Math.sin(t * 20) * 2 * k})`}>
          <path d="M0 0v-34" strokeWidth={6} />
        </g>
        <circle cy={-12} r={7} fill={I} />
        <L s={label} y={2} w={80} size={14} />
      </>
    );
  },
  thermometer: ({ fill }) => {
    const k = f1(fill, 0.4);
    return (
      <>
        <path d="M-10 -30v-58a10 10 0 0 1 20 0v58a18 18 0 1 1 -20 0z" fill={Wh} />
        <circle cy={-16} r={12} fill={R} stroke="none" />
        <path d={`M0 -20v${-62 * k}`} stroke={R} strokeWidth={9} />
        <path d="M16 -84h9M16 -70h6M16 -56h9M16 -42h6" />
      </>
    );
  },
  progress: ({ c, fill, label }) => {
    const k = f1(fill, 0.3);
    return (
      <>
        <rect x={-50} y={-34} width={100} height={26} rx={13} fill={Wh} />
        <rect x={-45} y={-29} width={Math.max(14, 90 * k)} height={16} rx={8} fill={c} stroke="none" />
        {/* The bar never makes up a number: viewers would take it for a result. */}
        {label && <L s={label} y={-50} w={90} size={22} />}
      </>
    );
  },
  scale: ({ c, fill }) => {
    const a = ((fill ?? 0.5) - 0.5) * 34;
    return (
      <>
        <path d="M0 -6v-82M-24 0h48l-8 -10h-32z" fill={c} strokeWidth={5} />
        <g transform={`translate(0 -86) rotate(${a})`}>
          <path d="M-42 0h84" strokeWidth={6} />
          {[-42, 42].map((x) => (
            <g key={x} transform={`translate(${x} 0) rotate(${-a})`}>
              <path d="M0 0l-15 34M0 0l15 34" strokeWidth={2.5} />
              <path d="M-19 34h38q-4 14 -19 14t-19 -14z" fill={Y} />
            </g>
          ))}
        </g>
        <circle cy={-88} r={5} fill={R} />
      </>
    );
  },
  machine: ({ c, label, t }) => (
    <>
      <path d="M-30 -100h50l-14 22h-22z" fill={Gy} />
      <rect x={-46} y={-78} width={84} height={64} rx={7} fill={c} />
      <rect x={-38} y={-68} width={50} height={32} rx={4} fill={Wh} />
      <L s={label ?? '???'} x={-13} y={-52} w={46} size={21} />
      {[0, 1, 2].map((i) => (
        <circle
          key={i}
          cx={25}
          cy={-64 + i * 13}
          r={4.4}
          fill={Math.floor(t * 5) % 3 === i ? Y : Wh}
          strokeWidth={2.4}
        />
      ))}
      <g transform={`translate(-22 -25) rotate(${t * 90})`}>
        <path d="M-8 0h16M0 -8v16" strokeWidth={4} />
      </g>
      <path d="M38 -36h12v16h-12z" fill={Gy} />
      <path d="M-36 -14v14M28 -14v14" strokeWidth={6} />
    </>
  ),
  button: ({ label, t }) => (
    <>
      <path d="M-46 -26h92v26h-92z" fill={Y} />
      <path d={`M-28 -26v${-13 + Math.max(0, Math.sin(t * 3)) * 3}a28 15 0 0 1 56 0v13z`} fill={R} />
      <L s={label} y={-13} w={86} size={(label ?? '').length > 8 ? 10.5 : 18} />
    </>
  ),
  lever: ({ c, fill }) => (
    <>
      <g transform={`translate(0 -14) rotate(${-40 + (fill ?? 0) * 80})`}>
        <path d="M0 0v-62" strokeWidth={7} />
        <circle cy={-66} r={11} fill={R} />
      </g>
      <path d="M-34 0v-12q0 -8 8 -8h52q8 0 8 8v12z" fill={c} />
    </>
  ),
  cloud: ({ c, label }) => (
    <>
      <path
        d="M-30 -14a19 19 0 0 1 -3 -38a25 25 0 0 1 46 -13a21 21 0 0 1 27 27a14 14 0 0 1 -3 24z"
        fill={c === O ? Wh : c}
      />
      <L s={label} y={-36} w={66} />
    </>
  ),
  sun: ({ t }) => (
    <g transform="translate(0 -48)">
      <g transform={`rotate(${t * 14})`} stroke={O} strokeWidth={6}>
        {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
          <path key={a} transform={`rotate(${a})`} d="M0 -35v-12" />
        ))}
      </g>
      <circle r={27} fill={Y} />
      {eyes(0, -3, 9)}
      {smile(0, 6, 8)}
    </g>
  ),
  moon: () => (
    <>
      <path d="M14 -92a44 44 0 1 0 28 62a36 36 0 0 1 -28 -62z" fill="#FFE9A8" />
      <circle cx={-16} cy={-44} r={5} fill="#EBCB74" strokeWidth={2} />
      <circle cx={-2} cy={-22} r={4} fill="#EBCB74" strokeWidth={2} />
    </>
  ),
  star: ({ c }) => <path d={star(48)} transform="translate(0 -46)" fill={c === O ? Y : c} />,
  planet: ({ c }) => (
    <g transform="translate(0 -48)">
      <circle r={29} fill={c} />
      <path d="M-22 -10q22 9 48 -2M-28 6q26 10 54 -1" stroke={Wh} strokeWidth={3} fill="none" />
      <path d="M-27 9C-58 22 -46 34 2 13S56 -18 27 -11" fill="none" strokeWidth={5} />
    </g>
  ),
  earth: ({ t }) => (
    <g transform="translate(0 -48)">
      <circle r={45} fill="#5DB7F5" />
      <g fill={Gr} strokeWidth={2.5} transform={`rotate(${Math.sin(t) * 5})`}>
        <path d="M-34 -26q16 -14 28 -6q4 12 -8 16q2 14 -8 14q-14 -6 -12 -24z" />
        <path d="M8 -4q14 -8 26 2q2 18 -14 28q-12 -4 -12 -30z" />
      </g>
      {eyes(2, -8, 10)}
      {smile(2, 2, 7)}
    </g>
  ),
  tree: ({ c, t }) => (
    <>
      <path d="M-7 0v-38h14v38z" fill="#A9774A" />
      <g transform={`rotate(${Math.sin(t * 1.6) * 2})`}>
        <path
          d="M-22 -30a20 20 0 0 1 -9 -34a24 24 0 0 1 33 -29a23 23 0 0 1 29 27a20 20 0 0 1 -9 36z"
          fill={c === O ? Gr : c}
        />
      </g>
    </>
  ),
  plant: ({ c, fill, t }) => {
    const g = 0.4 + 0.6 * (fill ?? 1);
    return (
      <>
        <g transform={`translate(0 -34) scale(${g}) rotate(${Math.sin(t * 2) * 3})`}>
          <path d="M0 4v-54" fill="none" stroke={Gr} strokeWidth={6} />
          <path d="M0 -26q-30 2 -30 -24q28 -2 30 24zM0 -38q28 0 28 -24q-28 0 -28 24z" fill={Gr} />
        </g>
        <path d="M-26 -36h52l-7 36h-38z" fill={c} />
      </>
    );
  },
  flower: ({ c }) => (
    <>
      <path d="M0 0v-52M0 -18q22 0 22 -16q-20 -2 -22 16z" stroke={Gr} strokeWidth={6} fill={Gr} />
      {[0, 60, 120, 180, 240, 300].map((a) => (
        <ellipse
          key={a}
          transform={`translate(0 -68) rotate(${a})`}
          cx={0}
          cy={-18}
          rx={10}
          ry={14}
          fill={c === O ? Pk : c}
        />
      ))}
      <circle cy={-68} r={11} fill={Y} />
    </>
  ),
  mountain: ({ c }) => (
    <>
      <path d="M-50 0L-8 -92L16 -50L28 -66L50 0z" fill={c === O ? '#9AA5B8' : c} />
      <path d="M-22 -62L-8 -92L9 -62l-8 -4l-7 9l-8 -8z" fill={Wh} />
    </>
  ),
  fire: ({ t }) => {
    const w = Math.sin(t * 13) * 5;
    return (
      <>
        <path
          d={`M${w} -96C${14 + w} -70 38 -60 34 -28C32 -8 16 0 0 0S-34 -8 -34 -30C-34 -48 -20 -52 -18 -72C-8 -66 ${-4 + w} -80 ${w} -96z`}
          fill={O}
        />
        <path
          d={`M${w * 0.6} -52C8 -38 18 -32 16 -18C15 -7 8 -4 0 -4S-16 -8 -16 -20C-16 -32 -4 -36 ${w * 0.6} -52z`}
          fill={Y}
          strokeWidth={2.5}
        />
      </>
    );
  },
  drop: ({ c }) => (
    <>
      <path d="M0 -96C22 -62 34 -46 34 -30a34 30 0 0 1 -68 0C-34 -46 -22 -62 0 -96z" fill={c === O ? '#6CC5FF' : c} />
      <path d="M-18 -30q0 13 12 17" stroke={Wh} strokeWidth={6} fill="none" />
    </>
  ),
  bolt: ({ c }) => <path d="M8 -98L-34 -42h26L-12 0L34 -60H8z" fill={c === O ? Y : c} />,
  snowflake: ({ t }) => (
    <g transform={`translate(0 -46) rotate(${t * 20})`} stroke={B} strokeWidth={6}>
      {[0, 60, 120, 180, 240, 300].map((a) => (
        <path key={a} transform={`rotate(${a})`} d="M0 0v-42M0 -28l-10 -10M0 -28l10 -10" fill="none" />
      ))}
    </g>
  ),
  rock: ({ label }) => (
    <>
      <path d="M-46 0q-8 -34 12 -52q10 -30 40 -24q34 2 38 34q10 24 2 42z" fill="#B4B8C2" />
      <path d="M-24 -46l12 10l-4 14M16 -62l4 16" fill="none" strokeWidth={3} />
      <L s={label} y={-26} w={74} size={22} />
    </>
  ),
  wave: ({ t }) => (
    <g transform={`translate(${Math.sin(t * 2) * 5} 0)`}>
      <path
        d="M-50 0c4 -52 38 -96 78 -78c18 10 14 32 -2 30c4 -14 -14 -18 -20 -4c-6 18 14 32 44 34v18z"
        fill="#5DB7F5"
      />
      <path d="M-34 -6c4 -28 18 -48 34 -54" fill="none" stroke={Wh} strokeWidth={5} />
    </g>
  ),
  heart: ({ c, t }) => (
    <path
      transform={`translate(0 -46) scale(${1 + Math.max(0, Math.sin(t * 7)) * 0.07})`}
      d="M0 44C-62 4 -46 -44 -20 -42Q-4 -40 0 -24Q4 -40 20 -42C46 -44 62 4 0 44z"
      fill={c === O ? R : c}
    />
  ),
  skull: () => (
    <>
      <path d="M-38 -56a38 40 0 0 1 76 0q0 22 -14 30v20h-48v-20q-14 -8 -14 -30z" fill={Wh} />
      <circle cx={-15} cy={-54} r={10} fill={I} />
      <circle cx={15} cy={-54} r={10} fill={I} />
      <path d="M0 -40l-5 11h10zM-10 -6v-12M0 -6v-12M10 -6v-12" />
    </>
  ),
  bomb: ({ t }) => (
    <>
      <circle cx={-4} cy={-36} r={36} fill="#2B2B33" />
      <path d="M12 -70l10 -10l10 9l-9 10z" fill={Gy} />
      <path d="M28 -76q12 -18 20 -6" fill="none" />
      <path
        d={star(9 + Math.sin(t * 30) * 4, 0.45, 6)}
        transform="translate(48 -82)"
        fill={Y}
        stroke={O}
        strokeWidth={2}
      />
      <path d="M-24 -46q4 -12 14 -15" stroke={Wh} strokeWidth={5} fill="none" />
    </>
  ),
  virus: ({ c, t }) => (
    <g transform={`translate(0 -48) rotate(${t * 20})`} fill={c === O ? Gr : c}>
      {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
        <g key={a} transform={`rotate(${a})`}>
          <path d="M0 -28v-14" />
          <circle cy={-44} r={5} />
        </g>
      ))}
      <circle r={30} />
      <g transform={`rotate(${-t * 20})`}>
        <path d="M-17 -10l11 5M17 -10l-11 5M-9 12q9 -8 18 0" fill="none" />
        {eyes(0, -1, 9)}
      </g>
    </g>
  ),
  cell: ({ c, t }) => (
    <g transform={`translate(0 -46) scale(${1 + Math.sin(t * 3) * 0.03} ${1 - Math.sin(t * 3) * 0.03})`}>
      <ellipse rx={46} ry={40} fill={c === O ? '#FFD3DE' : c} />
      <circle cx={6} cy={2} r={16} fill={Pu} />
      <circle cx={9} cy={0} r={5} fill={I} />
      <ellipse cx={-24} cy={-14} rx={9} ry={5} fill={O} />
      <ellipse cx={-20} cy={18} rx={8} ry={5} fill={O} />
    </g>
  ),
  dna: ({ c, t }) => (
    <g fill="none">
      {Array.from({ length: 9 }, (_, i) => {
        const y = -94 + i * 11,
          a = Math.sin(i * 0.75 + t * 2.4) * 24;
        return <path key={i} d={`M${-a} ${y}H${a}`} stroke={[Y, Gr, B][i % 3]} strokeWidth={5} />;
      })}
      {[1, -1].map((s) => (
        <path
          key={s}
          d={Array.from(
            { length: 23 },
            (_, i) => `${i ? 'L' : 'M'}${(s * Math.sin(i * 0.3 + t * 2.4) * 24).toFixed(1)} ${-96 + i * 4.2}`,
          ).join('')}
          stroke={s > 0 ? I : c}
          strokeWidth={6}
        />
      ))}
    </g>
  ),
  atom: ({ c, t }) => (
    <g transform="translate(0 -48)" fill="none">
      {[0, 60, 120].map((a, i) => (
        <g key={a} transform={`rotate(${a})`}>
          <ellipse rx={46} ry={16} />
          <circle cx={Math.cos(t * 4 + i * 2) * 46} cy={Math.sin(t * 4 + i * 2) * 16} r={6} fill={B} />
        </g>
      ))}
      <circle r={11} fill={c} />
    </g>
  ),
  pill: ({ c }) => (
    <g transform="translate(0 -44) rotate(-35)">
      <rect x={-44} y={-19} width={88} height={38} rx={19} fill={Wh} />
      <path d="M0 -19h25a19 19 0 0 1 0 38h-25z" fill={c === O ? R : c} />
    </g>
  ),
  flask: ({ c, t, fill }) => (
    <>
      <path d="M-12 -96v34l-28 50q-5 12 8 12h64q13 0 8 -12l-28 -50v-34z" fill="rgba(220,240,255,.5)" />
      <path
        d={`M${-24 - 9 * f1(fill, 0.6)} -${28 * f1(fill, 0.6) + 8}q14 ${Math.sin(t * 5) * 5} 28 0t28 0l12 20q3 8 -6 8h-60q-9 0 -6 -8z`}
        fill={c === O ? Pu : c}
        strokeWidth={2.5}
      />
      <circle cx={Math.sin(t * 3) * 8} cy={-48 - ((t * 26) % 38)} r={4} fill={Pu} strokeWidth={2} />
      <path d="M-18 -97h36" strokeWidth={7} />
    </>
  ),
  microscope: ({ c }) => (
    <>
      <path d="M-34 0h64v-9h-64z" fill={c} />
      <path d="M10 -8c28 -12 26 -52 -4 -58" fill="none" strokeWidth={8} />
      <g transform="rotate(-24 -8 -60)">
        <rect x={-19} y={-92} width={20} height={54} rx={4} fill={Wh} />
        <rect x={-15} y={-101} width={12} height={10} fill={I} />
      </g>
      <path d="M-26 -24h34" strokeWidth={7} />
    </>
  ),
  bug: ({ c, t }) => (
    <>
      <path
        d={`M-22 -50l-20 -${10 + Math.sin(t * 18) * 4}M-25 -34h-22M-22 -18l-18 ${10 + Math.sin(t * 18) * 4}M22 -50l20 -${10 - Math.sin(t * 18) * 4}M25 -34h22M22 -18l18 ${10 - Math.sin(t * 18) * 4}M-9 -72l-9 -16M9 -72l9 -16`}
        fill="none"
      />
      <ellipse cy={-34} rx={26} ry={32} fill={c === O ? R : c} />
      <path d="M-19 -56a21 21 0 0 1 38 0z" fill={I} />
      <path d="M0 -56v54" />
      <circle cx={-11} cy={-36} r={5} fill={I} />
      <circle cx={12} cy={-26} r={5} fill={I} />
      {[-7, 7].map((x) => (
        <circle key={x} cx={x} cy={-62} r={3} fill={Wh} stroke="none" />
      ))}
    </>
  ),
  apple: ({ c }) => (
    <>
      <path
        d="M0 -70C-14 -84 -44 -74 -42 -42C-40 -14 -22 0 -10 -2Q0 -5 10 -2C22 0 40 -14 42 -42C44 -74 14 -84 0 -70z"
        fill={c === O ? R : c}
      />
      <path d="M0 -70q-2 -14 6 -24" fill="none" />
      <path d="M6 -82q18 -18 30 -6q-14 14 -30 6z" fill={Gr} />
    </>
  ),
  pizza: () => (
    <>
      <path d="M0 -2L-42 -80Q0 -104 42 -80z" fill="#FFD97A" />
      <path d="M-46 -76Q0 -108 46 -76l-5 -12Q0 -112 -41 -88z" fill="#D9924A" />
      <circle cx={-13} cy={-66} r={8} fill={R} />
      <circle cx={14} cy={-60} r={8} fill={R} />
      <circle cx={0} cy={-34} r={7} fill={R} />
    </>
  ),
  burger: () => (
    <>
      <path d="M-42 -50a42 34 0 0 1 84 0z" fill="#E2A050" />
      <path d="M-46 -50h92l-8 11h-14l-9 8l-9 -8h-42z" fill={Gr} />
      <rect x={-43} y={-39} width={86} height={15} rx={7} fill="#7A4B2A" />
      <path d="M-42 -24h84v9q0 13 -13 13h-58q-13 0 -13 -13z" fill="#E2A050" />
      <path d="M-18 -68l4 -3M4 -74l5 1M20 -64l4 2" stroke={Wh} />
    </>
  ),
  cake: ({ c, t }) => (
    <>
      <path d="M0 -76v-14" stroke={B} strokeWidth={6} />
      <path d={`M0 ${-104 + Math.sin(t * 15) * 2}q8 9 0 13q-8 -4 0 -13z`} fill={Y} strokeWidth={2} />
      <path d="M-42 -46h84v46h-84z" fill="#FFE3B8" />
      <path d="M-32 -74h64v28h-64z" fill="#FFE3B8" />
      <path
        d="M-32 -74h64v11q-8 10 -16 0q-8 10 -16 0q-8 10 -16 0q-8 10 -16 0zM-42 -46h84v11q-10 11 -21 0q-10 11 -21 0q-10 11 -21 0q-10 11 -21 0z"
        fill={c === O ? Pk : c}
      />
    </>
  ),
  coffee: ({ c, t }) => (
    <>
      <g fill="none" stroke={Gy}>
        {[-12, 6].map((x, i) => (
          <path key={x} d={`M${x} -72q${Math.sin(t * 3 + i) * 9} -9 0 -16t0 -14`} />
        ))}
      </g>
      <path d="M28 -52q22 -4 20 14t-28 18" fill="none" strokeWidth={7} />
      <path d="M-34 -62h62v36q0 24 -24 24h-14q-24 0 -24 -24z" fill={c} />
    </>
  ),
  banana: () => <path d="M-36 -78q4 -10 12 -4q0 48 62 50q12 6 2 16q-70 18 -80 -48z" fill={Y} />,
  chef_pot: ({ c, t }) => (
    <>
      <g fill="none" stroke={Gy}>
        {[-16, 0, 16].map((x, i) => (
          <path key={x} d={`M${x} -72q${Math.sin(t * 4 + i) * 8} -9 0 -16`} />
        ))}
      </g>
      <path d="M-50 -44h12M38 -44h12" strokeWidth={9} />
      <path d="M-40 -58h80v44q0 14 -14 14h-52q-14 0 -14 -14z" fill={c} />
      <path d="M-44 -60h88" strokeWidth={7} />
    </>
  ),
  cat: ({ c, t }) => (
    <>
      <path d={`M30 -8q24 -8 ${16 + Math.sin(t * 3) * 6} -38`} fill="none" strokeWidth={8} />
      <path d="M-24 0q-8 -46 20 -48q32 0 34 48z" fill={c} />
      <path d="M-36 -58l-2 -36l19 13h16l19 -13l-2 36q-3 18 -25 18t-25 -18z" fill={c} />
      {eyes(-11, -63, 10, 3.6)}
      <path d="M-14 -55h6l-3 4zM-34 -56l-14 -3M-34 -51l-14 3M12 -56l14 -3M12 -51l14 3" fill={Pk} strokeWidth={2.4} />
    </>
  ),
  dog: ({ c, t }) => (
    <g fill={c === O ? '#D8A65F' : c}>
      <path d={`M34 -40q14 -8 ${12 + Math.sin(t * 16) * 8} -24`} fill="none" strokeWidth={8} />
      <path d="M-18 0v-40h50v40h-11v-20h-27v20z" />
      <path d="M-42 -72q0 -18 20 -18t22 18v20q0 14 -20 14t-22 -14z" />
      <path d="M-40 -80q-12 10 -6 28q10 0 12 -22zM-2 -80q12 10 6 28q-10 0 -12 -22z" fill="#8C6239" />
      {eyes(-21, -68, 8, 3)}
      <ellipse cx={-21} cy={-56} rx={5} ry={4} fill={I} />
    </g>
  ),
  fish: ({ c, t }) => (
    <g transform={`translate(0 -42) rotate(${Math.sin(t * 5) * 5})`}>
      <path d="M26 0l22 -20v40z" fill={c} />
      <ellipse cx={-6} rx={38} ry={25} fill={c} />
      <circle cx={-25} cy={-6} r={5} fill={Wh} />
      <circle cx={-26} cy={-6} r={2} fill={I} stroke="none" />
      <path d="M-2 -8q8 8 0 16M12 -7q8 7 0 14" fill="none" />
    </g>
  ),
  bird: ({ c, t }) => (
    <g transform="translate(0 -40)">
      <path d="M-34 -4l-16 5l15 6" fill={Y} />
      <ellipse rx={34} ry={26} fill={c} />
      <path d={`M4 0q14 ${-34 * Math.sin(t * 12)} 32 -6q-10 14 -32 6z`} fill={Wh} />
      <circle cx={-18} cy={-7} r={4} fill={I} />
      <path d="M-6 25v14M8 25v14" />
    </g>
  ),
  duck: ({ c }) => (
    <g fill={c === O ? Y : c}>
      <path d="M-30 -42q-12 40 16 40h38q24 -4 22 -40q-14 14 -36 6z" />
      <circle cx={-16} cy={-66} r={24} />
      <path d="M-38 -66q-14 2 -12 10q10 4 18 -2z" fill={O} />
      <circle cx={-22} cy={-71} r={3.6} fill={I} stroke="none" />
    </g>
  ),
  ball: ({ c }) => (
    <g transform="translate(0 -36)">
      <circle r={36} fill={c} />
      <path d="M-36 0q36 -20 72 0M0 -36q-20 36 0 72" fill="none" stroke={Wh} strokeWidth={5} />
      <circle r={36} fill="none" />
    </g>
  ),
  dice: ({ c, label }) => (
    <>
      <rect x={-36} y={-74} width={72} height={72} rx={12} fill={c === O ? Wh : c} />
      {label ? (
        <L s={label} y={-38} w={60} size={36} />
      ) : (
        [
          [-17, -55],
          [17, -55],
          [0, -38],
          [-17, -21],
          [17, -21],
        ].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r={6.5} fill={I} stroke="none" />)
      )}
    </>
  ),
  gift: ({ c }) => (
    <>
      <path d="M0 -72q-34 -30 -34 -8q2 12 34 8q32 4 34 -8q0 -22 -34 8z" fill={Y} />
      <rect x={-38} y={-52} width={76} height={52} fill={c} />
      <rect x={-43} y={-70} width={86} height={19} fill={c} />
      <path d="M-8 -70h16v70h-16z" fill={Y} />
    </>
  ),
  balloon: ({ c, t, label }) => (
    <g transform={`rotate(${Math.sin(t * 2) * 5})`}>
      <path d="M0 -32q8 14 0 32" fill="none" strokeWidth={2.5} />
      <path d="M0 -98a30 33 0 0 1 0 66a30 33 0 0 1 0 -66z" fill={c === O ? R : c} />
      <path d="M-5 -26l5 -8l5 8z" fill={c === O ? R : c} />
      <L s={label} y={-65} w={48} fill={Wh} />
    </g>
  ),
  umbrella: ({ c }) => (
    <>
      <path d="M0 -84v70q0 14 14 12" fill="none" strokeWidth={6} />
      <path
        d="M-48 -44a48 48 0 0 1 96 0q-8 -10 -16 0q-8 -10 -16 0q-8 -10 -16 0q-8 -10 -16 0q-8 -10 -16 0q-8 -10 -16 0z"
        fill={c}
      />
    </>
  ),
  hammer: ({ c }) => (
    <g transform="rotate(28 0 -50)">
      <rect x={-6} y={-72} width={12} height={72} rx={4} fill="#A9774A" />
      <path d="M-30 -96h48q10 4 12 22h-60z" fill={c === O ? Gy : c} />
    </g>
  ),
  wrench: ({ c }) => (
    <g transform="rotate(35 0 -50)">
      <path d="M-8 -8v-54q-16 -8 -12 -26l12 12h16l12 -12q4 18 -12 26v54q0 8 -8 8t-8 -8z" fill={c === O ? Gy : c} />
    </g>
  ),
  megaphone: ({ c, t }) => (
    <>
      <path d="M-12 -34l6 30h-14l-8 -28z" fill={Gy} />
      <path d="M-40 -66h18L26 -94v76L-22 -34h-18z" fill={c} />
      <path d="M26 -94q14 38 0 76" fill={Wh} />
      <g stroke={Y} strokeWidth={5} opacity={0.5 + 0.5 * Math.sin(t * 14)}>
        <path d="M40 -76l10 -7M44 -56h11M40 -36l10 7" />
      </g>
    </>
  ),
  guitar: ({ c }) => (
    <g transform="rotate(24 0 -50)">
      <rect x={-5} y={-100} width={10} height={52} fill="#7A4B2A" />
      <path d="M-15 -54q15 -9 30 0q8 12 2 20q18 12 8 28q-25 14 -50 0q-10 -16 8 -28q-6 -8 2 -20z" fill={c} />
      <circle cy={-32} r={8} fill={I} />
    </g>
  ),
  door: ({ c, fill, label }) => (
    <>
      <rect x={-32} y={-100} width={64} height={100} fill={I} />
      <path d={`M-32 -100L${32 - 40 * (fill ?? 0)} ${-100 + 10 * (fill ?? 0)}V${-8 * (fill ?? 0)}L-32 0z`} fill={c} />
      <circle cx={20 - 38 * (fill ?? 0)} cy={-48} r={4} fill={Y} />
      <L s={label} y={-74} w={54} fill={Wh} />
    </>
  ),
  ladder: ({ c }) => (
    <g fill="none" stroke={I}>
      <path d="M-20 0l6 -100M20 0l-6 -100M-18 -20h36M-17 -40h34M-16 -60h32M-15 -80h30" strokeWidth={10} />
      <path d="M-20 0l6 -100M20 0l-6 -100M-18 -20h36M-17 -40h34M-16 -60h32M-15 -80h30" stroke={c} strokeWidth={4} />
    </g>
  ),
  desk: ({ c }) => (
    <>
      <path d="M-46 -46v46M46 -46v46" strokeWidth={8} />
      <path d="M-50 -58h100v13h-100z" fill={c === O ? '#D8A65F' : c} />
      <path d="M14 -45h30v22h-30z" fill={c === O ? '#D8A65F' : c} />
      <circle cx={29} cy={-34} r={3} fill={I} />
    </>
  ),
  chair: ({ c }) => (
    <>
      <path d="M-24 0v-46M24 0v-46" strokeWidth={7} />
      <path d="M-28 -100h14v54h-14z" fill={c} />
      <rect x={-30} y={-52} width={60} height={13} rx={5} fill={c} />
    </>
  ),
  bed: ({ c }) => (
    <>
      <path d="M-50 0v-60M50 0v-40" strokeWidth={8} />
      <rect x={-48} y={-32} width={96} height={20} fill={Wh} />
      <path d="M-14 -40h62v28h-62z" fill={c} />
      <rect x={-44} y={-46} width={27} height={15} rx={7} fill={Wh} />
    </>
  ),
  wall: ({ c }) => (
    <>
      <rect x={-46} y={-96} width={92} height={96} fill={c === O ? '#D8734A' : c} />
      <path
        d="M-46 -72h92M-46 -48h92M-46 -24h92M-16 -96v24M16 -96v24M-30 -72v24M0 -72v24M30 -72v24M-16 -48v24M16 -48v24M-30 -24v24M0 -24v24M30 -24v24"
        strokeWidth={3}
      />
    </>
  ),
  bridge: ({ c }) => (
    <>
      <path d="M-50 -30q50 -46 100 0" fill="none" strokeWidth={6} />
      <path d="M-30 -44v16M-10 -52v24M10 -52v24M30 -44v16" />
      <path d="M-50 -30h100v12h-100z" fill={c} />
      <path d="M-32 -18v18M32 -18v18" strokeWidth={8} />
    </>
  ),
  stairs: ({ c }) => <path d="M-48 0v-20h24v-20h24v-20h24v-20h24v80z" fill={c} />,
  bin: ({ c }) => (
    <>
      <path d="M-32 -72h64l-7 72h-50z" fill={c === O ? Gy : c} />
      <path d="M-40 -78h80M-10 -86h20M-13 -58l3 46M13 -58l-3 46" strokeWidth={6} />
    </>
  ),
  cart: ({ c }) => (
    <>
      <path d="M-50 -88h14l14 58h52" fill="none" strokeWidth={6} />
      <path d="M-32 -74h80l-10 36h-62z" fill={c} />
      <circle cx={-14} cy={-10} r={8} fill={Wh} />
      <circle cx={24} cy={-10} r={8} fill={Wh} />
    </>
  ),
  bucket: ({ c, fill }) => (
    <>
      <path d="M-32 -64a32 30 0 0 1 64 0" fill="none" />
      <path d="M-36 -64h72l-10 64h-52z" fill={c} />
      {(fill ?? 0) > 0.05 && <path d={`M-34 -64q17 ${-14 * (fill ?? 0)} 34 0t34 0z`} fill="#6CC5FF" />}
    </>
  ),
  question: ({ c }) => (
    <text
      textAnchor="middle"
      y={0}
      fontFamily="Londrina"
      fontWeight={900}
      fontSize={132}
      fill={c}
      strokeWidth={6}
      paintOrder="stroke"
    >
      ?
    </text>
  ),
  exclaim: ({ c }) => (
    <text
      textAnchor="middle"
      y={0}
      fontFamily="Londrina"
      fontWeight={900}
      fontSize={132}
      fill={c === O ? R : c}
      strokeWidth={6}
      paintOrder="stroke"
    >
      !
    </text>
  ),
  arrow: ({ c }) => <path d="M-48 -60h52v-24l46 36l-46 36v-24h-52z" fill={c} />,
  cross: () => <path d="M-32 -84l64 68M32 -84l-64 68" stroke={R} strokeWidth={19} />,
  check: () => <path d="M-38 -48l26 30l52 -64" stroke={Gr} strokeWidth={19} fill="none" />,
  bubble: ({ c, label }) => (
    <>
      <path d="M-48 -92h96q6 0 6 6v50q0 6 -6 6h-52l-20 24l2 -24h-26q-6 0 -6 -6v-50q0 -6 6 -6z" fill={c} />
      <L s={label ?? '...'} y={-61} w={90} size={22} fill={Wh} />
    </>
  ),
  eye: ({ c, t }) => (
    <g transform="translate(0 -46)">
      <path d="M-48 0Q0 -48 48 0Q0 48 -48 0z" fill={Wh} />
      <g transform={`translate(${Math.sin(t * 1.5) * 9} 0)`}>
        <circle r={19} fill={c === O ? B : c} />
        <circle r={9} fill={I} />
        <circle cx={5} cy={-6} r={4} fill={Wh} stroke="none" />
      </g>
    </g>
  ),
  speaker: ({ c, t }) => (
    <>
      <path d="M-42 -62h20l28 -24v76l-28 -24h-20z" fill={c} />
      <path
        d="M18 -64q12 16 0 32M31 -76q22 28 0 56"
        fill="none"
        opacity={0.4 + 0.6 * Math.abs(Math.sin(t * 6))}
        strokeWidth={6}
      />
    </>
  ),
  link: ({ c }) => (
    <g fill="none" transform="translate(0 -46) rotate(-30)">
      <rect x={-46} y={-15} width={52} height={30} rx={15} strokeWidth={15} />
      <rect x={-6} y={-15} width={52} height={30} rx={15} strokeWidth={15} />
      <rect x={-46} y={-15} width={52} height={30} rx={15} stroke={c} strokeWidth={8} />
      <rect x={-6} y={-15} width={52} height={30} rx={15} stroke={Gy} strokeWidth={8} />
    </g>
  ),
  custom: ({ shapes, label, c }) => (
    <>
      {(shapes ?? []).slice(0, 40).map((s, i) => {
        const st = {
          fill: s.fill === 'none' ? 'none' : s.fill ? col(s.fill, 'white') : 'none',
          stroke: s.stroke === 'none' ? 'none' : s.stroke ? col(s.stroke, 'ink') : I,
          strokeWidth: s.strokeWidth ?? 4,
        };
        if (s.kind === 'path' && s.d && /^[MmLlHhVvCcSsQqTtAaZz0-9eE,.\s+-]+$/.test(s.d))
          return <path key={i} d={s.d} {...st} />;
        if (s.kind === 'circle') return <circle key={i} cx={s.cx ?? 0} cy={s.cy ?? -50} r={s.r ?? 20} {...st} />;
        if (s.kind === 'ellipse')
          return <ellipse key={i} cx={s.cx ?? 0} cy={s.cy ?? -50} rx={s.rx ?? 20} ry={s.ry ?? 14} {...st} />;
        if (s.kind === 'rect')
          return (
            <rect key={i} x={s.x ?? -20} y={s.y ?? -40} width={s.w ?? 40} height={s.h ?? 40} rx={s.rx ?? 4} {...st} />
          );
        if (s.kind === 'line') return <line key={i} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} {...st} />;
        if (s.kind === 'text')
          return (
            <text
              key={i}
              x={s.x ?? 0}
              y={s.y ?? -40}
              textAnchor="middle"
              fontFamily="Londrina"
              fontWeight={900}
              fontSize={s.size ?? 20}
              fill={s.fill ? col(s.fill, 'ink') : I}
              stroke="none"
            >
              {s.text}
            </text>
          );
        return null;
      })}
      {!shapes?.length && (
        <>
          <rect x={-46} y={-66} width={92} height={62} rx={7} fill={c} />
          <L s={label ?? '?'} y={-35} w={84} size={24} fill={Wh} />
        </>
      )}
    </>
  ),
};

/** Default colours so a prop looks right even when the director gives none. */
const DEFAULT: Record<string, string> = {
  box: '#DDAF73',
  truck: B,
  car: R,
  computer: '#CFE8FF',
  laptop: B,
  phone: B,
  server: Gr,
  chip: Te,
  robot: Te,
  datablock: B,
  card: B,
  sign: '#A9774A',
  chart: B,
  machine: Pu,
  shield: B,
  map: R,
  rocket: R,
  stairs: Gy,
  bridge: '#A9774A',
  umbrella: Pu,
  bubble: B,
  bank: Y,
  shop: R,
  skyscraper: '#7D8BA5',
  house: R,
  boat: R,
  mountain: O,
  cat: '#F2A65A',
  book: R,
  plant: '#C96F4A',
  atom: R,
};
export const drawable = (type: string) => type in PROPS;
export const PropArtwork: React.FC<{
  type: string;
  color?: string;
  label?: string;
  fill?: number;
  t: number;
  shapes?: Shape[];
}> = ({ type, color, label, fill, t, shapes }) => (
  <g stroke={I} strokeWidth={4} strokeLinejoin="round" strokeLinecap="round">
    {(PROPS[type] ?? PROPS.custom)({
      c: color ? col(color) : (DEFAULT[type] ?? O),
      label: PROPS[type] ? label : (label ?? type),
      fill,
      t,
      shapes,
    })}
  </g>
);
