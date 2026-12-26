import React from 'react';
import { useCurrentFrame, useVideoConfig } from 'remotion';
import type { Cam } from '../animation-engine/world';
import { ease } from '../animation-engine/math';

/** Applies an engine camera to SVG children. depth < 1 moves less, which reads as distance (parallax). */
export const CameraRig: React.FC<{ cam: Cam; W: number; H: number; depth?: number; children: React.ReactNode }> = ({
  cam,
  W,
  H,
  depth = 1,
  children,
}) => {
  const z = 1 + (cam.z - 1) * depth,
    cx = W / 2 + (cam.cx - W / 2) * depth,
    cy = H / 2 + (cam.cy - H / 2) * depth;
  return (
    <g
      transform={`translate(${W / 2 + cam.sx * depth} ${H / 2 + cam.sy * depth}) rotate(${cam.rot}) scale(${z}) translate(${-cx} ${-cy})`}
    >
      {children}
    </g>
  );
};
const useProgress = (from: number, dur: number) => {
  const f = useCurrentFrame(),
    { fps } = useVideoConfig();
  return ease.inOut((f / fps - from) / dur);
};
/** Standalone presets for hand-built compositions. Children are SVG. */
export const CameraZoom: React.FC<{
  x: number;
  y: number;
  to?: number;
  from?: number;
  start?: number;
  duration?: number;
  children: React.ReactNode;
}> = ({ x, y, to = 1.6, from = 1, start = 0, duration = 1, children }) => {
  const { width: W, height: H } = useVideoConfig(),
    k = useProgress(start, duration),
    z = from + (to - from) * k,
    q = Math.min(1, Math.max(0, (z - 1) / Math.max(0.01, Math.max(to, from) - 1)));
  return (
    <CameraRig cam={{ cx: W / 2 + (x - W / 2) * q, cy: H / 2 + (y - H / 2) * q, z, sx: 0, sy: 0, rot: 0 }} W={W} H={H}>
      {children}
    </CameraRig>
  );
};
export const CameraPan: React.FC<{
  fromX: number;
  toX: number;
  zoom?: number;
  start?: number;
  duration?: number;
  children: React.ReactNode;
}> = ({ fromX, toX, zoom = 1.3, start = 0, duration = 1.5, children }) => {
  const { width: W, height: H } = useVideoConfig(),
    k = useProgress(start, duration);
  return (
    <CameraRig cam={{ cx: fromX + (toX - fromX) * k, cy: H / 2, z: zoom, sx: 0, sy: 0, rot: 0 }} W={W} H={H}>
      {children}
    </CameraRig>
  );
};
