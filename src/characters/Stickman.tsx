import React from 'react';
import { CAST, COLORS } from '../core/catalog';
import type { CharState } from '../animation-engine/world';
import type { Face } from './faces';
import type { Pt } from '../animation-engine/math';

const INK = COLORS.ink;
const W = 10.5; // limb stroke in rig units
/** A limb with a softened joint. */
const limb = (a: Pt, b: Pt, c: Pt) => {
  const k = 0.7,
    p = { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k },
    q = { x: b.x + (c.x - b.x) * (1 - k), y: b.y + (c.y - b.y) * (1 - k) };
  return `M${a.x} ${a.y}L${p.x} ${p.y}Q${b.x} ${b.y} ${q.x} ${q.y}L${c.x} ${c.y}`;
};

const Eye: React.FC<{ x: number; f: Face; side: number }> = ({ x, f, side }) => {
  if (f.heart > 0.5)
    return (
      <path
        transform={`translate(${x} -2) scale(1.25)`}
        d="M0 9C-14 -1 -9 -12 0 -5C9 -12 14 -1 0 9Z"
        fill={COLORS.red}
        stroke={INK}
        strokeWidth={2}
      />
    );
  if (f.spiral > 0.5)
    return (
      <path
        transform={`translate(${x} -1)`}
        d="M0 0c3-3 6 2 2 5c-6 4-12-3-8-9c5-8 17-4 15 6"
        fill="none"
        stroke={INK}
        strokeWidth={3}
        strokeLinecap="round"
      />
    );
  if (f.lid > 0.82) {
    const up = f.mouthCurve > 4 ? -8 : 6;
    return (
      <path d={`M${x - 10} 0Q${x} ${up} ${x + 10} 0`} fill="none" stroke={INK} strokeWidth={4} strokeLinecap="round" />
    );
  }
  const h = f.eyeH,
    w = f.eyeW,
    open = 1 - f.lid;
  const px = Math.max(-w + f.pupil * 0.75, Math.min(w - f.pupil * 0.75, f.lookX)),
    py = Math.max(-h * open + f.pupil * 0.6, Math.min(h * open - f.pupil * 0.6, f.lookY));
  return (
    <g>
      <ellipse
        cx={x}
        cy={-2 + h * f.lid * 0.35}
        rx={w}
        ry={Math.max(2, h * (0.25 + 0.75 * open))}
        fill="#fff"
        stroke={INK}
        strokeWidth={3}
      />
      <circle cx={x + px} cy={-2 + py + h * f.lid * 0.35} r={f.pupil} fill={INK} />
      <circle
        cx={x + px + f.pupil * 0.3}
        cy={-2 + py + h * f.lid * 0.35 - f.pupil * 0.35}
        r={f.pupil * 0.32}
        fill="#fff"
      />
      {f.lid > 0.25 && (
        <path
          d={`M${x - w - 1.5} ${-2 + h * f.lid * 0.35 - h * (0.25 + 0.75 * open) * 0.72}h${2 * w + 3}`}
          stroke={INK}
          strokeWidth={4}
          strokeLinecap="round"
        />
      )}
      {side === 0 && null}
    </g>
  );
};

const FaceView: React.FC<{ f: Face; t: number; r: number }> = ({ f, t, r }) => {
  const shiftX = f.lookX * 0.85,
    shiftY = f.lookY * 0.55,
    gap = 14.5;
  const mx = shiftX * 1.1 + f.mouthX,
    my = 17 + shiftY * 0.6,
    w = f.mouthW,
    c = f.mouthCurve,
    o = f.mouthOpen;
  const brow = (s: number) => {
    const y = -20 - f.browY + (s > 0 ? -f.browSkew : 0),
      a = -f.browTilt * s;
    return (
      <g transform={`translate(${s * gap} ${y}) rotate(${a})`}>
        <path d="M-8.5 1Q0 -4 8.5 1" fill="none" stroke={INK} strokeWidth={4.4} strokeLinecap="round" />
      </g>
    );
  };
  const upper = `M${-w} ${-c * 0.45}Q0 ${c * 0.75 - o * 0.32} ${w} ${-c * 0.45}`;
  return (
    <g transform={`scale(${r / 45})`}>
      <g transform={`translate(${shiftX} ${shiftY - 3})`}>
        {f.blush > 0.1 &&
          [-1, 1].map((s) => (
            <ellipse key={s} cx={s * 26} cy={14} rx={7.5} ry={4.5} fill={COLORS.pink} opacity={0.6 * f.blush} />
          ))}
        <Eye x={-gap} f={f} side={0} />
        <Eye x={gap} f={f} side={1} />
        {brow(-1)}
        {brow(1)}
      </g>
      <g transform={`translate(${mx} ${my})`}>
        {o > 1.4 ? (
          <g>
            <path
              d={`${upper}Q${w * 0.95} ${c * 0.4 + o} 0 ${c * 0.75 + o}Q${-w * 0.95} ${c * 0.4 + o} ${-w} ${-c * 0.45}Z`}
              fill="#5B1420"
              stroke={INK}
              strokeWidth={3.4}
              strokeLinejoin="round"
            />
            {o > 7 && <ellipse cx={0} cy={c * 0.6 + o * 0.72} rx={w * 0.45} ry={o * 0.2} fill="#FF7A85" />}
            {f.teeth > 0.5 && o > 4 && (
              <path
                d={`M${-w * 0.68} ${-c * 0.05 - o * 0.08}Q0 ${c * 0.75 - o * 0.2} ${w * 0.68} ${-c * 0.05 - o * 0.08}L${w * 0.6} ${c * 0.3 + o * 0.1}Q0 ${c * 0.75 + o * 0.12} ${-w * 0.6} ${c * 0.3 + o * 0.1}Z`}
                fill="#fff"
              />
            )}
          </g>
        ) : (
          <path
            d={`M${-w} ${-c * 0.45}Q0 ${c * 1.25} ${w} ${-c * 0.45}`}
            fill="none"
            stroke={INK}
            strokeWidth={4.2}
            strokeLinecap="round"
          />
        )}
      </g>
      {f.tears > 0.3 &&
        [-1, 1].map((s) =>
          [0, 1].map((n) => {
            const k = (t * 1.5 + n * 0.5 + (s > 0 ? 0.2 : 0)) % 1;
            return (
              <path
                key={`${s}${n}`}
                transform={`translate(${s * (19 + k * 17)} ${3 + k * k * 48}) scale(${1 - k * 0.35})`}
                d="M0 -7C5 0 5 5 0 5C-5 5 -5 0 0 -7Z"
                fill="#6CC5FF"
                stroke={INK}
                strokeWidth={1.6}
                opacity={1 - k * 0.6}
              />
            );
          }),
        )}
      {f.sweat > 0.3 && (
        <path
          transform={`translate(34 ${-22 + ((t * 16) % 15)})`}
          d="M0 -9C6 0 6 7 0 7C-6 7 -6 0 0 -9Z"
          fill="#9BDCFF"
          stroke={INK}
          strokeWidth={2}
        />
      )}
    </g>
  );
};

/** What makes each cast member recognisable. Drawn in head space (0,0 = head centre, r = head radius). */
const HeadBack: React.FC<{ look: string; r: number; accent: string; sway: number }> = ({ look, r, accent, sway }) => {
  if (look === 'professor')
    return (
      <path
        d={`M${-r} 6l-17 -4l9 -10l-15 -10l15 -7l-6 -17l16 3l3 -17l12 12l8 -9l5 12M${r} 6l17 -4l-9 -10l15 -10l-15 -7l6 -17l-16 3l-3 -17l-12 12l-8 -9`}
        fill="#fff"
        stroke={INK}
        strokeWidth={4}
        strokeLinejoin="round"
      />
    );
  if (look === 'bun')
    return (
      <g>
        <circle cx={0} cy={-r - 26} r={19} fill="#D9DCE3" stroke={INK} strokeWidth={4.5} />
        <circle cx={0} cy={-6} r={r + 13} fill="#D9DCE3" stroke={INK} strokeWidth={4.5} />
      </g>
    );
  if (look === 'ponytail')
    return (
      <path
        d={`M${-r * 0.55} ${-r * 0.75}q${-48 - sway} ${-12} ${-52 - sway * 2} 44q18 -8 26 -2q8 -20 34 -26z`}
        fill={accent}
        stroke={INK}
        strokeWidth={4.5}
        strokeLinejoin="round"
      />
    );
  return null;
};
const HeadFront: React.FC<{ look: string; r: number; accent: string; sway: number; lookX: number }> = ({
  look,
  r,
  accent,
  sway,
  lookX,
}) => {
  const s = lookX * 0.85;
  switch (look) {
    case 'scarf':
      return (
        <path
          d={`M-6 ${-r + 2}q-10 -16 -3 -25M2 ${-r}q0 -18 9 -25M9 ${-r + 3}q9 -9 19 -10`}
          fill="none"
          stroke={INK}
          strokeWidth={4.6}
          strokeLinecap="round"
        />
      );
    case 'cap':
      return (
        <g stroke={INK} strokeWidth={4.5} strokeLinejoin="round">
          <path d={`M${-r + 3} -15a${r - 2} ${r + 1} 0 0 1 ${2 * r - 6} 0z`} fill={accent} />
          <path d={`M4 -17q36 -5 ${r + 15} 5q-22 9 -58 -2z`} fill={accent} />
          <circle cx={0} cy={-r - 2} r={4.5} fill="#fff" />
        </g>
      );
    case 'professor':
    case 'bun':
      return (
        <g transform={`translate(${s} -5)`} fill="rgba(160,215,255,.18)" stroke={INK} strokeWidth={3.6}>
          <circle cx={-15} cy={0} r={16} />
          <circle cx={15} cy={0} r={16} />
          <path d="M-1 0h2M-31 -3l-9 -4M31 -3l9 -4" />
        </g>
      );
    case 'tie':
      return (
        <path
          transform={`translate(${s} 9)`}
          d="M0 0C-5 -8 -23 -7 -27 6C-18 10 -7 8 0 3C7 8 18 10 27 6C23 -7 5 -8 0 0Z"
          fill={INK}
        />
      );
    case 'villain':
      return (
        <g>
          <g stroke={INK} strokeWidth={4.5} strokeLinejoin="round">
            <path d="M-27 -86h54l-4 52h-46z" fill="#34203F" />
            <path d="M-26 -49h51l-1 13h-49z" fill={accent} strokeWidth={2.5} />
            <path d="M-47 -34q47 11 94 0" fill="none" strokeWidth={11} strokeLinecap="round" />
          </g>
          <path
            transform={`translate(${s} 13)`}
            d="M0 0q-12 -8 -20 0q-6 5 -12 -3M0 0q12 -8 20 0q6 5 12 -3"
            fill="none"
            stroke={INK}
            strokeWidth={4}
            strokeLinecap="round"
          />
        </g>
      );
    case 'ponytail':
      return (
        <path
          d={`M${-r + 1} -8Q${-r * 0.7} ${-r - 7} 0 ${-r - 4}Q${r * 0.9} ${-r} ${r} -8Q${r * 0.45} ${-r * 0.7} ${-r * 0.1} ${-r * 0.62}Q${-r * 0.6} ${-r * 0.5} ${-r + 1} -8Z`}
          fill={accent}
          stroke={INK}
          strokeWidth={4.2}
          strokeLinejoin="round"
        />
      );
    case 'robot':
      return (
        <g stroke={INK} strokeWidth={4.5}>
          <path d={`M0 ${-r}q${sway} -12 ${sway * 1.4} -21`} fill="none" />
          <circle cx={sway * 1.4} cy={-r - 26} r={7.5} fill={accent} />
        </g>
      );
    default:
      return null;
  }
};
const Costume: React.FC<{ name: string; r: number }> = ({ name, r }) => {
  const st = { stroke: INK, strokeWidth: 4.5, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const };
  switch (name) {
    case 'engineer':
      return (
        <g {...st}>
          <path d={`M${-r + 1} -16a${r - 1} ${r + 5} 0 0 1 ${2 * r - 2} 0z`} fill={COLORS.yellow} />
          <path d={`M${-r - 9} -15h${2 * r + 18}`} strokeWidth={8} />
          <path d="M-9 -62v26h18v-26z" fill={COLORS.yellow} />
        </g>
      );
    case 'chef':
      return (
        <g {...st}>
          <path d="M-30 -36c-26 -6 -20 -42 6 -37c6 -22 42 -22 48 0c26 -5 32 31 6 37z" fill="#fff" />
          <path d="M-30 -39h60v16h-60z" fill="#fff" />
        </g>
      );
    case 'detective':
      return (
        <g {...st}>
          <path d="M-38 -26q4 -44 38 -44t38 44z" fill="#B98A5A" />
          <path d="M-37 -33q37 9 74 0v8q-37 9 -74 0z" fill={INK} />
          <path d="M-60 -23q60 15 120 0" fill="none" strokeWidth={9} stroke="#8C6239" />
        </g>
      );
    case 'king':
      return (
        <g {...st}>
          <path d="M-34 -28l-7 -41l20 18l21 -29l21 29l20 -18l-7 41z" fill={COLORS.yellow} />
          <circle cx={0} cy={-41} r={5} fill={COLORS.red} strokeWidth={2.5} />
        </g>
      );
    case 'astronaut':
      return (
        <g>
          <circle r={r + 15} fill="rgba(155,220,255,.22)" stroke={INK} strokeWidth={5} />
          <path
            d={`M${-r} -31a${r + 9} ${r + 9} 0 0 1 24 -18`}
            fill="none"
            stroke="#fff"
            strokeWidth={7}
            strokeLinecap="round"
          />
        </g>
      );
    case 'scientist':
      return (
        <g {...st} fill="rgba(155,220,255,.35)">
          <path d={`M${-r} -8h10M${r - 10} -8h10`} />
          <rect x={-34} y={-26} width={33} height={38} rx={13} />
          <rect x={1} y={-26} width={33} height={38} rx={13} />
        </g>
      );
    case 'graduate':
      return (
        <g {...st}>
          <path d="M-26 -34v-15h52v15q-26 9 -52 0z" fill={INK} />
          <path d="M0 -76l58 21l-58 21l-58 -21z" fill="#2B2B33" />
          <path d="M42 -55v26" stroke={COLORS.yellow} />
        </g>
      );
    case 'wizard':
      return (
        <g {...st}>
          <path d="M-34 -30q22 -30 22 -74q22 26 46 74z" fill={COLORS.purple} />
          <path d="M-57 -27q57 14 114 0" strokeWidth={9} stroke={COLORS.purple} fill="none" />
          <path d="M2 -62l4 8l8 1l-6 6l2 8l-8 -4l-8 4l2 -8l-6 -6l8 -1z" fill={COLORS.yellow} strokeWidth={2} />
        </g>
      );
    case 'pirate':
      return (
        <g {...st}>
          <path d="M-54 -27q-3 -32 25 -34q29 -30 58 0q28 2 25 34q-54 -18 -108 0z" fill={INK} />
          <circle cx={0} cy={-51} r={7} fill="#fff" strokeWidth={0} />
          <path d="M-10 -39l20 -8M-10 -47l20 8" stroke="#fff" strokeWidth={3} />
        </g>
      );
    case 'party':
      return (
        <g {...st}>
          <path d="M-25 -34l27 -61l23 61q-25 9 -50 0z" fill={COLORS.pink} />
          <path d="M-14 -57l28 11M-7 -73l17 6" stroke={COLORS.yellow} strokeWidth={5} />
          <circle cx={2} cy={-96} r={8} fill={COLORS.blue} />
        </g>
      );
    case 'headphones':
      return (
        <g {...st}>
          <path d={`M${-r - 3} -2a${r + 3} ${r + 6} 0 0 1 ${2 * r + 6} 0`} fill="none" strokeWidth={8} />
          <rect x={-r - 13} y={-14} width={18} height={32} rx={8} fill={COLORS.red} />
          <rect x={r - 5} y={-14} width={18} height={32} rx={8} fill={COLORS.red} />
        </g>
      );
    case 'cowboy':
      return (
        <g {...st}>
          <path d="M-30 -30q-2 -42 16 -42q14 8 28 0q18 0 16 42z" fill="#C8864B" />
          <path d="M-66 -40q24 23 66 15q42 8 66 -15" fill="none" strokeWidth={10} stroke="#A5662F" />
        </g>
      );
    case 'police':
      return (
        <g {...st}>
          <path d="M-46 -52q46 -36 92 0l-12 22h-68z" fill={COLORS.blue} />
          <path d="M-35 -31q35 -9 70 0l5 11q-40 -9 -80 0z" fill={INK} />
          <circle cx={0} cy={-48} r={7} fill={COLORS.yellow} strokeWidth={2.5} />
        </g>
      );
    case 'superhero':
      return (
        <path
          d="M-46 -13q46 -14 92 0v15q-18 10 -36 2q-10 -6 -20 0q-18 8 -36 -2z"
          fill={COLORS.red}
          stroke={INK}
          strokeWidth={3}
        />
      );
    default:
      return null;
  }
};

/** Pure drawing: give it a state, it draws that instant. Animation comes from the engine. */
export const StickmanFigure: React.FC<{ cast: string; state: CharState; t: number }> = ({ cast, state, t }) => {
  if (!state.visible) return null;
  const c = CAST[cast] ?? CAST.stix,
    k = state.sk,
    p = state.pose,
    r = k.headR;
  const sway = Math.sin(t * 5) * 3 + (state.moving ? -13 : 0) + p.lean * -0.4;
  const headRot = p.lean * 0.55 + p.tilt;
  const far = '#3A3A42';
  const foot = (f: Pt) => `M${f.x - 3} ${f.y - 3}q13 -7 20 0`;
  const wide = 2 - state.squash;
  const cape = state.costume === 'superhero';
  const pop = state.costumeT < 0.35 ? 1 + Math.sin((state.costumeT / 0.35) * Math.PI) * 0.3 : 1;
  const onFace = ['shock', 'think', 'facepalm', 'cry', 'scared', 'dab'].includes(state.action);
  const behind = !onFace && k.haR.y < k.chest.y - 14;
  const nearArm = (
    <>
      <path
        d={limb(k.chest, k.elR, k.haR)}
        fill="none"
        stroke={INK}
        strokeWidth={W}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx={k.haR.x} cy={k.haR.y} r={8.2} fill={INK} />
    </>
  );
  const seated = state.action === 'sit' || state.action === 'sleep';
  return (
    <g
      transform={`translate(${state.x} ${state.y}) scale(${state.scale * state.facing} ${state.scale}) rotate(${p.rot}) scale(${wide} ${state.squash})`}
    >
      {seated && (
        <g stroke={INK} strokeWidth={5} strokeLinejoin="round">
          <path d={`M-26 ${k.hip.y + 9}l-8 ${-k.hip.y - 9}M26 ${k.hip.y + 9}l8 ${-k.hip.y - 9}`} />
          <rect x={-34} y={k.hip.y + 4} width={68} height={11} rx={5} fill={COLORS.yellow} />
        </g>
      )}
      {cape && (
        <path
          d={`M${k.chest.x - 4} ${k.chest.y}Q${-55 + sway * 2} ${k.chest.y + 50} ${-62 + sway * 3} ${k.hip.y + 34}L${k.hip.x + 6} ${k.hip.y + 16}Z`}
          fill={COLORS.red}
          stroke={INK}
          strokeWidth={4.5}
          strokeLinejoin="round"
        />
      )}
      <g fill="none" stroke={far} strokeWidth={W} strokeLinecap="round" strokeLinejoin="round">
        <path d={limb(k.hip, k.knL, k.ftL)} />
        <path d={foot(k.ftL)} />
        <path d={limb(k.chest, k.elL, k.haL)} />
      </g>
      <circle cx={k.haL.x} cy={k.haL.y} r={7.6} fill={far} />
      <g fill="none" stroke={INK} strokeWidth={W} strokeLinecap="round" strokeLinejoin="round">
        <path
          d={`M${k.hip.x} ${k.hip.y}Q${(k.hip.x + k.chest.x) / 2 - p.lean * 0.12} ${(k.hip.y + k.chest.y) / 2} ${k.chest.x} ${k.chest.y}L${(k.chest.x * 2 + k.head.x) / 3} ${(k.chest.y * 2 + k.head.y) / 3}`}
        />
        <path d={limb(k.hip, k.knR, k.ftR)} />
        <path d={foot(k.ftR)} />
      </g>
      {c.look === 'robot' && (
        <rect
          x={(k.chest.x + k.hip.x) / 2 - 19}
          y={k.chest.y + 3}
          width={38}
          height={(k.hip.y - k.chest.y) * 0.62}
          rx={7}
          fill="#E6FBF7"
          stroke={INK}
          strokeWidth={4.5}
          transform={`rotate(${p.lean} ${k.hip.x} ${k.hip.y})`}
        />
      )}
      {state.costume === 'scientist' && (
        <path
          d={`M${k.chest.x - 15} ${k.chest.y}L${k.hip.x - 25} ${k.hip.y + 28}H${k.hip.x + 25}L${k.chest.x + 15} ${k.chest.y}Z`}
          fill="#fff"
          stroke={INK}
          strokeWidth={4.5}
          strokeLinejoin="round"
        />
      )}
      {c.look === 'tie' && (
        <path
          d={`M${k.chest.x} ${k.chest.y - 2}l8 9l-5 6l9 34l-12 14l-12 -14l9 -34l-5 -6z`}
          fill={c.accent}
          stroke={INK}
          strokeWidth={3.2}
          strokeLinejoin="round"
        />
      )}
      {c.look === 'professor' && (
        <path
          d={`M${k.chest.x} ${k.chest.y - 3}l-17 -10v20zl17 -10v20z`}
          fill={c.accent}
          stroke={INK}
          strokeWidth={3.4}
          strokeLinejoin="round"
        />
      )}
      {behind && nearArm}
      <g transform={`translate(${k.head.x} ${k.head.y}) rotate(${headRot})`}>
        <HeadBack look={c.look} r={r} accent={c.accent} sway={sway} />
        {c.look === 'robot' ? (
          <rect x={-r} y={-r + 3} width={2 * r} height={2 * r - 6} rx={14} fill="#fff" stroke={INK} strokeWidth={6.5} />
        ) : (
          <circle r={r} fill="#fff" stroke={INK} strokeWidth={6.5} />
        )}
        {state.costume === 'superhero' && <Costume name="superhero" r={r} />}
        <g transform={`scale(${state.facing < 0 ? -1 : 1} 1)`}>
          <FaceView f={{ ...state.face, lookX: state.face.lookX, mouthX: state.face.mouthX }} t={t} r={r} />
        </g>
        {state.costume === 'none' ||
        !state.costume ||
        state.costume === 'superhero' ||
        state.costume === 'scientist' ||
        state.costume === 'headphones' ? (
          <HeadFront
            look={c.look}
            r={r}
            accent={c.accent}
            sway={sway}
            lookX={state.face.lookX * Math.sign(state.facing || 1)}
          />
        ) : (
          (c.look === 'professor' || c.look === 'bun') && (
            <HeadFront
              look={c.look}
              r={r}
              accent={c.accent}
              sway={sway}
              lookX={state.face.lookX * Math.sign(state.facing || 1)}
            />
          )
        )}
        {state.costume && state.costume !== 'none' && state.costume !== 'superhero' && (
          <g transform={`scale(${pop})`}>
            <Costume name={state.costume} r={r} />
          </g>
        )}
      </g>
      {c.look === 'scarf' && (
        <g stroke={INK} strokeWidth={3.8} strokeLinejoin="round">
          <path
            d={`M${k.chest.x - 4} ${k.chest.y - 4}q${-24 + sway} 2 ${-40 + sway * 2} ${17 + Math.sin(t * 6) * 5}l4 13q19 -13 41 -17z`}
            fill={c.accent}
          />
          <rect
            x={k.chest.x - 17}
            y={k.chest.y - 13}
            width={34}
            height={16}
            rx={8}
            fill={c.accent}
            transform={`rotate(${headRot * 0.6} ${k.chest.x} ${k.chest.y})`}
          />
        </g>
      )}
      {!behind && nearArm}
    </g>
  );
};

const EMOTE_COLOR: Record<string, string> = { '!': COLORS.red, '!!': COLORS.red, '?': COLORS.blue };
export const Emote: React.FC<{ kind: string; k: number; t: number; x: number; y: number; s: number }> = ({
  kind,
  k,
  t,
  x,
  y,
  s,
}) => {
  const inn = Math.min(1, k * 7),
    out = Math.min(1, (1 - k) * 6),
    z = s * (0.4 + 0.6 * (1 + 2.6 * (inn - 1) ** 3 + 1.6 * (inn - 1) ** 2));
  const st = { stroke: INK, strokeWidth: 4, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const };
  const body = (() => {
    switch (kind) {
      case '!':
      case '!!':
      case '?':
        return (
          <text
            textAnchor="middle"
            y={12}
            fontFamily="Londrina"
            fontWeight={900}
            fontSize={88}
            fill={EMOTE_COLOR[kind]}
            stroke={INK}
            strokeWidth={8}
            paintOrder="stroke"
            transform={`rotate(${Math.sin(t * 9) * 7})`}
          >
            {kind}
          </text>
        );
      case 'sweat':
        return (
          <g {...st} fill="#9BDCFF">
            {[-26, 0, 26].map((a, i) => (
              <path
                key={a}
                transform={`rotate(${a}) translate(0 ${-26 - ((t * 60 + i * 9) % 26)})`}
                d="M0 -13C8 0 8 9 0 9C-8 9 -8 0 0 -13Z"
              />
            ))}
          </g>
        );
      case 'stars':
        return (
          <g {...st} fill={COLORS.yellow}>
            {[0, 1, 2, 3].map((i) => {
              const a = t * 5 + (i * Math.PI) / 2;
              return (
                <path
                  key={i}
                  transform={`translate(${Math.cos(a) * 58} ${Math.sin(a) * 15 + 8}) scale(${0.75 + Math.sin(a) * 0.25})`}
                  d="M0 -15l4 10l11 1l-8 7l3 11l-10 -6l-10 6l3 -11l-8 -7l11 -1z"
                />
              );
            })}
          </g>
        );
      case 'hearts':
        return (
          <g {...st} fill={COLORS.red}>
            {[0, 1, 2].map((i) => {
              const u = (t * 0.8 + i / 3) % 1;
              return (
                <path
                  key={i}
                  opacity={1 - u}
                  transform={`translate(${Math.sin(u * 7 + i * 2) * 26 + (i - 1) * 24} ${10 - u * 78}) scale(${1.1 + u * 0.5})`}
                  d="M0 10C-18 -3 -10 -15 0 -6C10 -15 18 -3 0 10Z"
                />
              );
            })}
          </g>
        );
      case 'anger':
        return (
          <g
            transform={`scale(${1 + Math.sin(t * 18) * 0.1})`}
            fill="none"
            stroke={COLORS.red}
            strokeWidth={8}
            strokeLinecap="round"
          >
            <path d="M-9 -28q0 19 -20 19M9 -28q0 19 20 19M-9 12q0 -14 -20 -14M9 12q0 -14 20 -14" />
          </g>
        );
      case 'zzz':
        return (
          <g fontFamily="Londrina" fontWeight={900} fill={COLORS.blue}>
            {[0, 1, 2].map((i) => {
              const u = (t * 0.5 + i / 3) % 1;
              return (
                <text key={i} x={u * 48} y={-u * 74 + 12} fontSize={26 + u * 32} opacity={Math.sin(u * Math.PI)}>
                  Z
                </text>
              );
            })}
          </g>
        );
      case 'idea':
        return (
          <g {...st}>
            <g stroke={COLORS.yellow} strokeWidth={6}>
              {[0, 45, 90, 135, 180, 225, 315].map((a) => (
                <path
                  key={a}
                  transform={`rotate(${a - 90}) translate(0 -46)`}
                  d={`M0 0v${-11 - Math.sin(t * 12) * 4}`}
                />
              ))}
            </g>
            <path d="M-12 14h24v13h-24z" fill="#D5D8DE" />
            <path d="M-13 14C-13 4 -27 -3 -27 -18a27 27 0 0 1 54 0C27 -3 13 4 13 14Z" fill={COLORS.yellow} />
          </g>
        );
      case 'music':
        return (
          <g fontSize={58} fontFamily="DejaVu Sans" fill={COLORS.purple}>
            {['♪', '♫'].map((n, i) => (
              <text key={n} x={-40 + i * 46} y={Math.sin(t * 7 + i * 2) * 13}>
                {n}
              </text>
            ))}
          </g>
        );
      case 'sparkle':
        return (
          <g fill={COLORS.yellow} {...st} strokeWidth={3}>
            {[
              [-50, 8, 1],
              [0, -30, 1.4],
              [50, 4, 0.9],
            ].map(([a, b, q], i) => (
              <path
                key={i}
                transform={`translate(${a} ${b}) scale(${q * (0.65 + 0.35 * Math.sin(t * 9 + i * 2))})`}
                d="M0 -19Q3 -3 19 0Q3 3 0 19Q-3 3 -19 0Q-3 -3 0 -19Z"
              />
            ))}
          </g>
        );
      default:
        return (
          <g fill={INK}>
            {[-26, 0, 26].map((a, i) => (
              <circle key={a} cx={a} cy={-7 * Math.max(0, Math.sin(t * 7 - i))} r={8} />
            ))}
          </g>
        );
    }
  })();
  return (
    <g transform={`translate(${x} ${y}) scale(${z})`} opacity={out}>
      {body}
    </g>
  );
};
