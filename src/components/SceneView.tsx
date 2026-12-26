import React from 'react';
import { AbsoluteFill } from 'remotion';
import { Emote, StickmanFigure } from '../characters/Stickman';
import { TRANSITION_SECONDS, type ResolvedScene } from '../animation-engine/resolve';
import { cameraAt, charState, diagramArea, jointPos, project } from '../animation-engine/world';
import { AnimatedBackground } from './AnimatedBackground';
import { AnimatedProps, PropGlow } from './AnimatedProps';
import { AnimatedText, Subtitles } from './AnimatedText';
import { CameraRig } from './Camera';
import { Boil } from './Boil';
import { DiagramAnimation } from './DiagramAnimation';
import { SceneTransition, coverContent } from './SceneTransition';
import { SpeechBubble } from './SpeechBubble';
import { THEMES } from './theme';

/** Draws one resolved scene at one instant. No hooks, no state: frame in, picture out. */
export const SceneView: React.FC<{ R: ResolvedScene; t: number }> = ({ R, t }) => {
  const { W, H, portrait } = R.stage,
    cam = cameraAt(R, t),
    theme = THEMES[R.settings.style];
  const states = Object.keys(R.chars).map((id) => ({ id, c: R.chars[id], s: charState(R, id, t) }));
  const Tr = TRANSITION_SECONDS,
    coverIn = R.transitionIn === 'cut' ? 0 : 1 - t / Tr,
    coverOut = R.transitionOut === 'cut' ? 0 : 1 - (R.frames / R.fps - 1 / R.fps - t) / Tr;
  const body =
    coverIn > 0
      ? coverContent(R.transitionIn, coverIn, 'in', W)
      : coverOut > 0
        ? coverContent(R.transitionOut, coverOut, 'out', W)
        : {};
  const topText = R.texts.some((q) => q.def.pos.startsWith('top') && t >= q.t && t < q.until);
  const seed = Math.floor(t * 7) % 6;
  return (
    <AbsoluteFill style={{ background: theme.paper, overflow: 'hidden' }}>
      <AbsoluteFill style={body}>
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ position: 'absolute', inset: 0 }}>
          <CameraRig cam={cam} W={W} H={H} depth={0.62}>
            <AnimatedBackground
              type={R.scene.background.type}
              tint={R.scene.background.tint}
              t={t + (R.scene.id.charCodeAt(R.scene.id.length - 1) % 10) * 7}
              stage={R.stage}
              theme={theme}
              detail={R.settings.backgroundDetail}
            />
          </CameraRig>
          <Boil on={R.settings.lineBoil} seed={seed} amp={portrait ? 3.4 : 2.6}>
            <CameraRig cam={cam} W={W} H={H}>
              {R.diagrams.map((d) => (
                <DiagramAnimation
                  key={d.def.id}
                  track={d}
                  t={t}
                  area={diagramArea(R, d.def.area)}
                  portrait={portrait}
                  tempo={R.settings.tempo}
                />
              ))}
              <PropGlow R={R} t={t} layer="back" />
              <AnimatedProps R={R} t={t} layer="back" />
              <PropGlow R={R} t={t} layer="front" />
              {states.map(
                ({ id, s }) =>
                  s.visible && (
                    <ellipse
                      key={id}
                      cx={s.x}
                      cy={R.stage.ground + 5}
                      rx={56 * s.scale}
                      ry={8 * s.scale}
                      fill="#1B1B1F"
                      opacity={0.1 * (1 - Math.min(0.8, s.pose.dy / 130))}
                    />
                  ),
              )}
              {states.map(({ id, c, s }) => (
                <StickmanFigure key={id} cast={c.def.cast} state={s} t={t} />
              ))}
              <AnimatedProps R={R} t={t} layer="front" />
              {states.map(({ id, c, s }) =>
                c.emotes
                  .filter((e) => t >= e.t && t < e.t + e.dur)
                  .map((e, i) => {
                    const h = jointPos(s, 'head');
                    return (
                      <Emote
                        key={`${id}${i}`}
                        kind={e.kind}
                        k={(t - e.t) / e.dur}
                        t={t}
                        x={h.x}
                        y={h.y - s.sk.headR * s.scale * (e.kind === 'stars' ? 1.35 : 1.95)}
                        s={s.scale * 0.9}
                      />
                    );
                  }),
              )}
            </CameraRig>
          </Boil>
          {states.map(({ id, c, s }, n) =>
            c.bubbles
              .filter((b) => t >= b.t && t < b.t + b.dur + 0.15)
              .map((b, i) => {
                const others = states.filter((o) => o.id !== id && o.s.visible),
                  away = others.length === 1 ? (others[0].s.x > s.x ? -1 : 1) : 0;
                return (
                  <SpeechBubble
                    key={`${id}${i}`}
                    text={b.text}
                    style={b.style}
                    u={t - b.t}
                    dur={b.dur}
                    head={project(R, cam, jointPos(s, 'head'))}
                    headR={s.sk.headR * s.scale * cam.z}
                    W={W}
                    H={H}
                    portrait={portrait}
                    side={away && (away < 0 ? s.x > W * 0.3 : s.x < W * 0.7) ? away : 0}
                    minY={(topText ? (portrait ? 300 : 170) : portrait ? 130 : 0) + (n % 2) * 4}
                  />
                );
              }),
          )}
        </svg>
        {R.texts.map((x) => (
          <AnimatedText key={x.def.id} track={x} t={t} W={W} portrait={portrait} />
        ))}
        <Subtitles R={R} t={t} />
      </AbsoluteFill>
      {coverIn > 0 && <SceneTransition type={R.transitionIn} cover={coverIn} phase="in" W={W} H={H} />}
      {coverOut > 0 && <SceneTransition type={R.transitionOut} cover={coverOut} phase="out" W={W} H={H} />}
    </AbsoluteFill>
  );
};
