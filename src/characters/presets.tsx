/**
 * Ready-made characters for hand-written Remotion compositions.
 * <StickmanThinking x={30} /> just works inside an <svg>; generated videos use the scene engine instead.
 */
import React, { useMemo } from 'react';
import { useCurrentFrame, useVideoConfig } from 'remotion';
import { CharacterDef, Scene, Settings } from '../core/schema';
import { resolveScene } from '../animation-engine/resolve';
import { charState } from '../animation-engine/world';
import { StickmanFigure } from './Stickman';

export interface StickmanProps {
  cast?: string;
  action?: string;
  x?: number;
  toX?: number;
  pointAt?: number;
  scale?: number;
  facing?: 'left' | 'right';
  expression?: string;
  costume?: string;
  delay?: number;
  expressiveness?: number;
}
export const StickmanCharacter: React.FC<StickmanProps> = ({
  cast = 'stix',
  action = 'idle',
  x = 50,
  toX,
  pointAt,
  scale = 1,
  facing = 'right',
  expression,
  costume,
  delay = 0,
  expressiveness = 1,
}) => {
  const f = useCurrentFrame(),
    { fps, width, height, durationInFrames } = useVideoConfig();
  const R = useMemo(() => {
    const settings = Settings.parse({ format: height > width ? 'short' : 'long', fps, expressiveness });
    const scene = Scene.parse({
      id: 'preset',
      lines: [{ text: '…' }],
      characters: [CharacterDef.parse({ id: 'c', cast, x, scale, facing, expression, costume })],
      timeline: [{ at: `${delay}s`, target: 'c', do: action, to: toX ?? pointAt, expression }],
    });
    return resolveScene(
      scene,
      settings,
      {
        hash: '',
        file: null,
        duration: durationInFrames / fps,
        words: [],
        provider: 'none',
        aligned: 'estimate',
        confidence: 0,
      },
      { index: 0, total: 1 },
    );
  }, [
    cast,
    action,
    x,
    toX,
    pointAt,
    scale,
    facing,
    expression,
    costume,
    delay,
    expressiveness,
    fps,
    width,
    height,
    durationInFrames,
  ]);
  return <StickmanFigure cast={cast} state={charState(R, 'c', f / fps)} t={f / fps} />;
};
const preset =
  (action: string, extra: Partial<StickmanProps> = {}): React.FC<StickmanProps> =>
  (p) => <StickmanCharacter action={action} {...extra} {...p} />;
export const StickmanWalking = preset('walk', { x: 10, toX: 85 });
export const StickmanRunning = preset('run', { x: 5, toX: 95 });
export const StickmanThinking = preset('think');
export const StickmanTalking = preset('talk');
export const StickmanPointing = preset('point', { pointAt: 85 });
export const StickmanSurprised = preset('surprised');
export const StickmanLaughing = preset('laugh');
export const StickmanExplaining = preset('explain');
export const StickmanCelebrating = preset('celebrate');
