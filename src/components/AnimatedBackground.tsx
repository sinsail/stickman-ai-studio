import React from 'react';
import { color } from '../core/catalog';
import type { Stage } from '../animation-engine/resolve';
import { rnd } from '../animation-engine/math';
import type { Theme } from './theme';

interface P {
  t: number;
  W: number;
  G: number;
  H: number;
  u: number;
  th: Theme;
  full: boolean;
}
const cloud = (x: number, y: number, s: number, k: string | number) => (
  <path
    key={k}
    transform={`translate(${x} ${y}) scale(${s})`}
    d="M-60 20a26 26 0 0 1 0 -50a40 40 0 0 1 74 -14a32 32 0 0 1 44 34a20 20 0 0 1 -4 30z"
    fill="#fff"
  />
);
const drift = (t: number, i: number, W: number, speed = 14) =>
  ((i * 0.37 * W + t * speed * (1 + i * 0.3)) % (W + 400)) - 200;
const plant = (x: number, G: number, u: number, t: number) => (
  <g transform={`translate(${x} ${G}) scale(${u})`}>
    <path
      d={`M0 -60q${-50 + Math.sin(t) * 4} -30 -44 -100q46 20 44 100q-10 -90 24 -140q34 60 -20 140q30 -60 70 -66q-6 50 -66 72`}
      fill="#DDF3E4"
    />
    <path d="M-34 -62h70l-10 62h-50z" fill="#FBE3D2" />
  </g>
);
const frame = (x: number, y: number, w: number, h: number, u: number, art?: React.ReactNode) => (
  <g transform={`translate(${x} ${y}) scale(${u})`}>
    <rect width={w} height={h} rx={6} fill="#fff" />
    {art}
  </g>
);
const window_ = (x: number, y: number, w: number, h: number, u: number, t: number) => (
  <g transform={`translate(${x} ${y}) scale(${u})`}>
    <rect width={w} height={h} rx={8} fill="#EAF6FF" />
    <g strokeWidth={0}>
      {cloud(((t * 9) % (w + 30)) - 10 < w - 50 ? 60 + ((t * 9) % Math.max(1, w - 120)) : 60, h * 0.4, 0.6, 0)}
    </g>
    <path d={`M${w / 2} 0v${h}M0 ${h / 2}h${w}`} />
    <path d={`M-12 ${h}h${w + 24}`} strokeWidth={9} />
  </g>
);
const skirting = ({ W, G }: P) => <path d={`M0 ${G}h${W}M0 ${G - 18}h${W}`} />;

const SETS: Record<string, (p: P) => React.ReactNode> = {
  plain: () => null,
  paper: ({ W, H, G, t }) => (
    <g strokeWidth={0} fill="#E3E8F0">
      {Array.from({ length: 60 }, (_, i) => (
        <circle key={i} cx={rnd(i, 1) * W} cy={rnd(i, 2) * G * 0.95 + Math.sin(t + i) * 6} r={4 + rnd(i, 3) * 5} />
      ))}
      <rect y={H} width={1} height={1} />
    </g>
  ),
  room: (p) => (
    <>
      {skirting(p)}
      {window_(p.W * 0.08, p.G * 0.17, 240, 220, p.u, p.t)}
      {p.full && (
        <>
          {frame(p.W * 0.72, p.G * 0.2, 170, 130, p.u, <path d="M10 110l45 -55l30 32l26 -22l48 45z" fill="#DDEBDC" />)}
          {plant(p.W * 0.94, p.G, p.u, p.t)}
          <ellipse cx={p.W / 2} cy={p.G + 55} rx={p.W * 0.36} ry={26} fill="#FFE9DA" />
        </>
      )}
    </>
  ),
  office: (p) => (
    <>
      {skirting(p)}
      {[0.06, 0.38, 0.7].map((x) => window_(p.W * x, p.G * 0.14, 300, 190, p.u, p.t + x * 9))}
      {p.full && (
        <>
          {[0.1, 0.74].map((x) => (
            <g key={x} transform={`translate(${p.W * x} ${p.G}) scale(${p.u})`}>
              <path d="M0 0v-96h210v96M0 -96h210" fill="#fff" />
              <path d="M60 -100v-60h90v60z" fill="#E7EEF8" />
            </g>
          ))}
          {plant(p.W * 0.6, p.G, p.u * 0.8, p.t)}
        </>
      )}
    </>
  ),
  classroom: (p) => (
    <>
      {skirting(p)}
      <g transform={`translate(${p.W * 0.5} ${p.G * 0.13}) scale(${p.u})`}>
        <rect x={-370} width={740} height={300} rx={10} fill="#DCEFE3" strokeWidth={10} />
        <path
          d="M-300 70q60 -40 110 0t110 0M-300 130h180M100 60l60 90h-120zM210 100a40 40 0 1 0 1 0"
          fill="none"
          stroke="#fff"
          strokeWidth={6}
        />
        <path d="M-370 316h740" strokeWidth={10} />
      </g>
      {p.full && (
        <g transform={`translate(${p.W * 0.07} ${p.G}) scale(${p.u})`}>
          <path d="M0 0v-110M90 0v-110M0 -110h90M0 -55h90" />
          <path d="M10 -112v-44h16v44M28 -112v-52h18v52M52 -112v-38h20v38" fill="#FCE6D5" />
        </g>
      )}
    </>
  ),
  lab: (p) => (
    <>
      {skirting(p)}
      {[0.06, 0.62].map((x) => (
        <g key={x} transform={`translate(${p.W * x} ${p.G * 0.24}) scale(${p.u})`}>
          <path d="M0 90h360v14h-360z" fill="#fff" />
          {[30, 100, 170, 250, 310].map((q, i) => (
            <g key={q}>
              <path
                d={`M${q - 9} 26h18v22l16 40h-50l16 -40z`}
                fill={['#E5F5FF', '#F3E8FF', '#E3F7EC', '#FFF1D6', '#FFE6EA'][i]}
              />
              <circle cx={q} cy={20 - ((p.t * 22 + i * 13) % 34)} r={4} fill="#fff" />
            </g>
          ))}
        </g>
      ))}
      {p.full && (
        <g transform={`translate(${p.W * 0.86} ${p.G}) scale(${p.u})`}>
          <path d="M-70 0v-120h140v120M-90 -120h180" fill="#fff" />
        </g>
      )}
    </>
  ),
  datacenter: (p) => (
    <>
      {Array.from({ length: p.H > p.W ? 6 : 11 }, (_, i) => {
        const w = p.W / (p.H > p.W ? 6 : 11);
        return (
          <g key={i} transform={`translate(${i * w} ${p.G * 0.2})`}>
            <rect x={8} width={w - 16} height={p.G * 0.8} rx={8} fill={i % 2 ? '#F1F4FA' : '#E8EDF6'} />
            {Array.from({ length: 9 }, (_, j) => (
              <g key={j} strokeWidth={0}>
                <rect x={24} y={24 + j * p.G * 0.085} width={w - 48} height={p.G * 0.052} rx={5} fill="#fff" />
                {[0, 1, 2].map((q) => (
                  <circle
                    key={q}
                    cx={38 + q * 18}
                    cy={24 + j * p.G * 0.085 + p.G * 0.026}
                    r={5}
                    fill={
                      Math.sin(p.t * (3 + rnd(i * 9 + j + q)) * 2 + i + j * 2 + q) > 0.1
                        ? ['#8BDDB2', '#9CCBFF', '#FFD27A'][q]
                        : '#DCE2EC'
                    }
                  />
                ))}
              </g>
            ))}
          </g>
        );
      })}
      <path d={`M0 ${p.G}h${p.W}`} />
    </>
  ),
  city: (p) => (
    <>
      {[0, 1].map((L) => (
        <g key={L} opacity={L ? 1 : 0.6}>
          {Array.from({ length: p.H > p.W ? 6 : 10 }, (_, i) => {
            const n = p.H > p.W ? 6 : 10,
              w = p.W / n,
              h = p.G * (0.25 + rnd(i, L + 4) * 0.32) * (L ? 0.8 : 1.35);
            return (
              <g key={i} transform={`translate(${i * w + L * 26 - 13} ${p.G})`}>
                <rect y={-h} width={w * 0.86} height={h} fill={L ? '#FAFBFE' : '#EDF1F7'} />
                {L
                  ? Array.from({ length: Math.floor(h / 62) }, (_, r) =>
                      [0, 1, 2].map((q) => (
                        <rect
                          key={`${r}${q}`}
                          x={w * (0.14 + q * 0.23)}
                          y={-h + 24 + r * 58}
                          width={w * 0.13}
                          height={28}
                          strokeWidth={2}
                          fill={Math.sin(p.t * 0.6 + r * 3 + q * 5 + i * 7) > 0.6 ? '#FFE7A6' : '#E6EFFA'}
                        />
                      )),
                    )
                  : null}
              </g>
            );
          })}
        </g>
      ))}
      {[0, 1, 2].map((i) => cloud(drift(p.t, i, p.W), p.G * (0.1 + i * 0.07), p.u * 0.9, i))}
      <path d={`M0 ${p.G}h${p.W}`} />
    </>
  ),
  street: (p) => (
    <>
      {Array.from({ length: p.H > p.W ? 3 : 5 }, (_, i) => {
        const n = p.H > p.W ? 3 : 5,
          w = p.W / n,
          h = p.G * (0.4 + rnd(i, 8) * 0.16);
        return (
          <g key={i} transform={`translate(${i * w} ${p.G - 8})`}>
            <rect
              x={6}
              y={-h}
              width={w - 12}
              height={h}
              fill={['#FFF1E6', '#EDF5FF', '#F0FAF0', '#FBF0FA', '#FFF9E3'][i % 5]}
            />
            <path d={`M${w * 0.1} ${-h * 0.42}h${w * 0.8}l14 34h${-w * 0.8 - 28}z`} fill="#fff" />
            <rect x={w * 0.16} y={-h * 0.28} width={w * 0.36} height={h * 0.2} fill="#E6F3FF" />
            <rect x={w * 0.62} y={-h * 0.3} width={w * 0.2} height={h * 0.3} fill="#fff" />
            <rect x={w * 0.2} y={-h * 0.84} width={w * 0.2} height={h * 0.22} fill="#E6F3FF" />
            <rect x={w * 0.6} y={-h * 0.84} width={w * 0.2} height={h * 0.22} fill="#E6F3FF" />
          </g>
        );
      })}
      <path d={`M0 ${p.G + 78}h${p.W}`} strokeDasharray="70 50" strokeDashoffset={0} strokeWidth={9} />
      <path d={`M0 ${p.G - 6}h${p.W}M0 ${p.G + 20}h${p.W}`} />
    </>
  ),
  park: (p) => (
    <>
      {[0, 1, 2].map((i) => cloud(drift(p.t, i, p.W), p.G * (0.12 + i * 0.09), p.u, i))}
      <path
        d={`M0 ${p.G}V${p.G * 0.76}Q${p.W * 0.25} ${p.G * 0.6} ${p.W * 0.52} ${p.G * 0.78}T${p.W} ${p.G * 0.72}V${p.G}z`}
        fill="#EEF8EA"
      />
      {[0.07, 0.3, 0.78, 0.94].map((x, i) => (
        <g
          key={x}
          transform={`translate(${p.W * x} ${p.G - (i % 2) * 24}) scale(${p.u * (1 + (i % 2) * 0.35)}) rotate(${Math.sin(p.t * 1.1 + i) * 1.2})`}
        >
          <path d="M-9 0v-90h18v90" fill="#F0E1D0" />
          <path d="M-60 -76a42 42 0 0 1 -4 -76a58 58 0 0 1 112 -20a46 46 0 0 1 14 92z" fill="#DDF3DD" />
        </g>
      ))}
      {p.full &&
        Array.from({ length: 14 }, (_, i) => (
          <path
            key={i}
            transform={`translate(${rnd(i, 3) * p.W} ${p.G + 20 + rnd(i, 4) * 90})`}
            d="M-8 0l-5 -14M0 0v-18M8 0l5 -14"
          />
        ))}
    </>
  ),
  mountains: (p) => (
    <>
      <path
        d={`M0 ${p.G}L${p.W * 0.18} ${p.G * 0.42}L${p.W * 0.34} ${p.G * 0.7}L${p.W * 0.56} ${p.G * 0.28}L${p.W * 0.76} ${p.G * 0.68}L${p.W * 0.88} ${p.G * 0.5}L${p.W} ${p.G * 0.7}V${p.G}z`}
        fill="#EDF1F8"
      />
      <path
        d={`M${p.W * 0.505} ${p.G * 0.38}L${p.W * 0.56} ${p.G * 0.28}L${p.W * 0.61} ${p.G * 0.38}l-30 -12l-26 26l-28 -28z`}
        fill="#fff"
      />
      {[0, 1].map((i) => cloud(drift(p.t, i, p.W), p.G * (0.16 + i * 0.12), p.u, i))}
      <path d={`M0 ${p.G}h${p.W}`} />
    </>
  ),
  beach: (p) => (
    <>
      <g transform={`translate(${p.W * 0.82} ${p.G * 0.2}) scale(${p.u})`}>
        <circle r={62} fill="#FFF0BF" />
      </g>
      <path
        d={`M0 ${p.G * 0.66}${Array.from({ length: 13 }, (_, i) => `q${p.W / 26} ${Math.sin(p.t * 2 + i) * 14} ${p.W / 13} 0`).join('')}V${p.G}H0z`}
        fill="#E1F3FF"
      />
      <g transform={`translate(${p.W * 0.1} ${p.G}) scale(${p.u})`}>
        <path d="M0 0q30 -120 6 -250" fill="none" strokeWidth={16} />
        <path
          d={`M6 -250q-90 -${30 + Math.sin(p.t) * 6} -130 40q70 -22 130 -40q90 -40 140 24q-70 -14 -140 -24q-30 -80 -100 -66q60 20 100 66q50 -80 110 -50q-70 10 -110 50z`}
          fill="#DDF3DD"
        />
      </g>
      <path d={`M0 ${p.G}h${p.W}`} />
    </>
  ),
  desert: (p) => (
    <>
      <circle cx={p.W * 0.78} cy={p.G * 0.24} r={64 * p.u} fill="#FFE7B0" />
      <path
        d={`M0 ${p.G}V${p.G * 0.8}Q${p.W * 0.3} ${p.G * 0.62} ${p.W * 0.56} ${p.G * 0.82}T${p.W} ${p.G * 0.76}V${p.G}z`}
        fill="#FFF1D8"
      />
      {[0.12, 0.88].map((x) => (
        <path
          key={x}
          transform={`translate(${p.W * x} ${p.G}) scale(${p.u})`}
          d="M-14 0v-170a14 14 0 0 1 28 0v60h16v-34a10 10 0 0 1 20 0v56h-36v88zM-14 -70h-34v-46a10 10 0 0 1 20 0v24h14"
          fill="#E2F3E0"
        />
      ))}
    </>
  ),
  space: (p) => (
    <>
      <rect x={-400} y={-400} width={p.W + 800} height={p.H + 800} fill="#EEF0FF" strokeWidth={0} />
      {Array.from({ length: 46 }, (_, i) => (
        <path
          key={i}
          transform={`translate(${rnd(i, 1) * p.W} ${rnd(i, 2) * p.G}) scale(${0.5 + rnd(i, 3) * 0.9 + Math.sin(p.t * 3 + i) * 0.2})`}
          d="M0 -14Q2 -2 14 0Q2 2 0 14Q-2 2 -14 0Q-2 -2 0 -14z"
          fill="#fff"
          strokeWidth={2}
        />
      ))}
      <g transform={`translate(${p.W * 0.84} ${p.G * 0.24}) scale(${p.u})`}>
        <circle r={74} fill="#FFE3EC" />
        <path d="M-70 24C-150 60 -110 96 10 40S150 -56 72 -32" fill="none" strokeWidth={9} />
      </g>
      <path d={`M-20 ${p.G + 40}Q${p.W / 2} ${p.G - 50} ${p.W + 20} ${p.G + 40}V${p.H + 60}H-20z`} fill="#fff" />
      {[0.2, 0.6, 0.85].map((x, i) => (
        <ellipse key={x} cx={p.W * x} cy={p.G + 60 + i * 14} rx={46} ry={13} fill="#EEF0FF" />
      ))}
    </>
  ),
  stage: (p) => (
    <>
      <path
        d={`M0 0h${p.W * 0.13}q-20 ${p.G * 0.6} -40 ${p.G}H0zM${p.W} 0h${-p.W * 0.13}q20 ${p.G * 0.6} 40 ${p.G}H${p.W}z`}
        fill="#FFDDE2"
      />
      <path
        d={`M0 0h${p.W}v60${Array.from({ length: 8 }, () => `q${-p.W / 16} 56 ${-p.W / 8} 0`).join('')}z`}
        fill="#FFCFD6"
      />
      {[0.3, 0.7].map((x, i) => (
        <path
          key={x}
          d={`M${p.W * x} 50L${p.W * (x - 0.16 + Math.sin(p.t * 0.9 + i * 2) * 0.06)} ${p.G + 40}h${p.W * 0.3}z`}
          fill="#FFF6D2"
          opacity={0.75}
          strokeWidth={0}
        />
      ))}
      <path d={`M0 ${p.G}h${p.W}M0 ${p.G + 80}h${p.W}`} />
    </>
  ),
  kitchen: (p) => (
    <>
      {skirting(p)}
      <g transform={`translate(${p.W * 0.05} ${p.G * 0.12}) scale(${p.u})`}>
        <path d="M0 0h300v130h-300zM150 0v130" fill="#fff" />
        <path d="M130 60v24M170 60v24" />
      </g>
      {window_(p.W * 0.46, p.G * 0.13, 190, 170, p.u, p.t)}
      <g transform={`translate(${p.W * 0.78} ${p.G}) scale(${p.u})`}>
        <path d="M0 0v-350h170v350zM0 -210h170M20 -240v-50M20 -190v60" fill="#EFF6FC" />
      </g>
      {p.full && (
        <g transform={`translate(${p.W * 0.03} ${p.G}) scale(${p.u})`}>
          <path d="M0 0v-130h330v130zM110 -130v130M220 -130v130" fill="#FFF8EE" />
          <path d="M-10 -142h350v12h-350z" fill="#fff" />
        </g>
      )}
    </>
  ),
  library: (p) => (
    <>
      {Array.from({ length: p.H > p.W ? 3 : 5 }, (_, i) => {
        const n = p.H > p.W ? 3 : 5,
          w = p.W / n;
        return (
          <g key={i} transform={`translate(${i * w} ${p.G * 0.12})`}>
            <rect x={8} width={w - 16} height={p.G * 0.88} fill="#FFFAF2" />
            {[0, 1, 2, 3].map((r) => (
              <g key={r}>
                <path d={`M8 ${p.G * 0.22 * (r + 1)}h${w - 16}`} strokeWidth={6} />
                {Array.from({ length: 8 }, (_, b) => {
                  const bh = p.G * (0.11 + rnd(b + r * 9 + i * 40) * 0.07);
                  return (
                    <rect
                      key={b}
                      x={24 + b * ((w - 48) / 8)}
                      y={p.G * 0.22 * (r + 1) - bh}
                      width={(w - 48) / 9}
                      height={bh}
                      fill={['#FFE1D3', '#DDEBFF', '#DFF4E6', '#FFF0C4', '#EDE3FF'][(b * 3 + r + i) % 5]}
                      strokeWidth={3}
                    />
                  );
                })}
              </g>
            ))}
          </g>
        );
      })}
      <path d={`M0 ${p.G}h${p.W}`} />
    </>
  ),
  factory: (p) => (
    <>
      <path
        d={`M0 ${p.G * 0.2}h${p.W}M${p.W * 0.2} ${p.G * 0.2}v${p.G * 0.18}h120M${p.W * 0.7} ${p.G * 0.2}v${p.G * 0.24}h-90`}
        strokeWidth={20}
      />
      {[
        [0.14, 0.56, 1],
        [0.86, 0.5, 1.3],
        [0.76, 0.68, 0.7],
      ].map(([x, y, s], i) => (
        <g
          key={i}
          transform={`translate(${p.W * x} ${p.G * y}) scale(${p.u * s}) rotate(${p.t * 24 * (i % 2 ? -1 : 1)})`}
        >
          {[0, 45, 90, 135, 180, 225, 270, 315].map((a) => (
            <path key={a} transform={`rotate(${a})`} d="M-14 -66l4 -26h20l4 26z" fill="#EEF1F6" />
          ))}
          <circle r={68} fill="#EEF1F6" />
          <circle r={24} fill="#fff" />
        </g>
      ))}
      <path d={`M0 ${p.G}h${p.W}`} />
    </>
  ),
  mind: (p) => (
    <>
      {Array.from({ length: 5 }, (_, i) => (
        <circle
          key={i}
          cx={p.W / 2}
          cy={p.G * 0.55}
          r={((i + ((p.t * 0.25) % 1)) / 5) * p.W * 0.62}
          fill="none"
          stroke="#E7E0F7"
          strokeWidth={14}
          opacity={1 - (i + ((p.t * 0.25) % 1)) / 5}
        />
      ))}
      {[0, 1, 2, 3, 4].map((i) =>
        cloud(p.W * (0.1 + 0.2 * i), p.G * (0.16 + (i % 2) * 0.13) + Math.sin(p.t + i) * 12, p.u, i),
      )}
    </>
  ),
  night: (p) => (
    <>
      <rect x={-400} y={-400} width={p.W + 800} height={p.H + 800} fill="#E6EAF9" strokeWidth={0} />
      <path
        transform={`translate(${p.W * 0.82} ${p.G * 0.2}) scale(${p.u})`}
        d="M20 -66a68 68 0 1 0 46 92a56 56 0 0 1 -46 -92z"
        fill="#FFF3C9"
      />
      {Array.from({ length: 26 }, (_, i) => (
        <circle
          key={i}
          cx={rnd(i, 1) * p.W}
          cy={rnd(i, 2) * p.G * 0.6}
          r={3 + 2 * Math.sin(p.t * 3 + i * 2)}
          fill="#fff"
          strokeWidth={0}
        />
      ))}
      <path
        d={`M0 ${p.G}V${p.G * 0.82}h${p.W * 0.1}l60 -50l60 50h${p.W * 0.2}v-60h90v60h${p.W * 0.2}l70 -56l70 56H${p.W}V${p.G}z`}
        fill="#D9DFF3"
      />
    </>
  ),
  shop: (p) => (
    <>
      {skirting(p)}
      {[0.24, 0.45].map((y) => (
        <g key={y}>
          <path d={`M${p.W * 0.05} ${p.G * y}h${p.W * 0.9}`} strokeWidth={9} />
          {Array.from({ length: p.H > p.W ? 7 : 13 }, (_, i) => {
            const n = p.H > p.W ? 7 : 13;
            return (
              <rect
                key={i}
                x={p.W * (0.07 + (i * 0.86) / n)}
                y={p.G * y - 46 - rnd(i, y * 10) * 40}
                width={(p.W * 0.86) / n - 16}
                height={46 + rnd(i, y * 10) * 40}
                rx={7}
                fill={['#FFE1D3', '#DDEBFF', '#DFF4E6', '#FFF0C4', '#EDE3FF'][i % 5]}
              />
            );
          })}
        </g>
      ))}
    </>
  ),
  underwater: (p) => (
    <>
      <rect x={-400} y={-400} width={p.W + 800} height={p.H + 800} fill="#E6F6FF" strokeWidth={0} />
      {Array.from({ length: 24 }, (_, i) => (
        <circle
          key={i}
          cx={rnd(i, 1) * p.W + Math.sin(p.t * 2 + i) * 12}
          cy={p.G - ((p.t * (40 + rnd(i, 2) * 60) + rnd(i, 3) * p.G) % p.G)}
          r={7 + rnd(i, 4) * 14}
          fill="#fff"
          strokeWidth={3}
        />
      ))}
      {[0.05, 0.13, 0.88, 0.95].map((x, i) => (
        <path
          key={x}
          d={`M${p.W * x} ${p.G + 20}q${Math.sin(p.t * 2 + i) * 40} -90 0 -170t0 -${130 + i * 20}`}
          fill="none"
          stroke="#BFE5CC"
          strokeWidth={20}
        />
      ))}
      <path d={`M0 ${p.G}q${p.W / 4} -24 ${p.W / 2} 0t${p.W / 2} 0V${p.H + 50}H0z`} fill="#FFF6E0" />
    </>
  ),
  burst: (p) => (
    <g strokeWidth={0} transform={`translate(${p.W / 2} ${p.G * 0.55}) rotate(${p.t * 5})`}>
      {Array.from({ length: 16 }, (_, i) => (
        <path
          key={i}
          transform={`rotate(${i * 22.5})`}
          d={`M0 0L${-p.H * 0.19} ${-p.H * 1.4}H${p.H * 0.19}z`}
          fill={i % 2 ? '#fff' : p.th.soft}
        />
      ))}
    </g>
  ),
};

export const AnimatedBackground: React.FC<{
  type: string;
  tint?: string;
  t: number;
  stage: Stage;
  theme: Theme;
  detail: 'none' | 'simple' | 'full';
}> = ({ type, tint, t, stage, theme, detail }) => {
  const { W, H, ground: G, portrait } = stage;
  const p: P = { t, W, H, G, u: portrait ? 1.15 : 1, th: theme, full: detail === 'full' };
  const kind = detail === 'none' ? 'plain' : type;
  const floating = kind === 'burst' || kind === 'mind' || kind === 'space' || kind === 'underwater';
  return (
    <g>
      <rect x={-400} y={-400} width={W + 800} height={H + 800} fill={theme.paper} />
      {tint && <rect x={-400} y={-400} width={W + 800} height={H + 800} fill={color(tint)} opacity={0.13} />}
      {theme.pattern === 'ruled' && (
        <g stroke="#DCE6F2" strokeWidth={2.5}>
          {Array.from({ length: Math.ceil(H / 54) }, (_, i) => (
            <path key={i} d={`M-100 ${i * 54}h${W + 200}`} />
          ))}
          <path d={`M${W * 0.07} -50V${H + 50}`} stroke="#F6C7C7" />
        </g>
      )}
      {theme.pattern === 'dots' && (
        <g fill="#FFE08A">
          {Array.from({ length: 26 }, (_, i) =>
            Array.from({ length: 16 }, (_, j) => (
              <circle key={`${i}-${j}`} cx={i * (W / 25)} cy={(j * H) / 15 + (i % 2) * (H / 30)} r={7} />
            )),
          )}
        </g>
      )}
      {!floating && (
        <>
          <rect x={-400} y={G} width={W + 800} height={H} fill={theme.floor} opacity={0.75} />
          {(kind === 'plain' || kind === 'paper') && (
            <path d={`M-100 ${G}h${W + 200}`} stroke={theme.line} strokeWidth={5} strokeLinecap="round" />
          )}
        </>
      )}
      <g
        stroke={theme.line}
        strokeWidth={4.5}
        strokeLinejoin="round"
        strokeLinecap="round"
        fill="none"
        opacity={kind === 'burst' ? 1 : 0.86}
      >
        {(SETS[kind] ?? SETS.plain)(p)}
      </g>
    </g>
  );
};
export const BACKGROUND_SETS = Object.keys(SETS);
