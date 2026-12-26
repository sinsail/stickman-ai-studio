import React, { useMemo } from 'react';
import {
  AbsoluteFill,
  Composition,
  Sequence,
  Html5Audio,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
  type CalculateMetadataFunction,
} from 'remotion';
import { CAST, CHARACTER_ACTIONS, COSTUMES, EXPRESSIONS, PROP_TYPES } from '../core/catalog';
import {
  DIMENSIONS,
  Scene,
  Settings,
  type Project,
  ThumbnailDef,
  type Settings as S,
  type VoiceTake,
} from '../core/schema';
import { resolveScene, resolveVideo } from '../animation-engine/resolve';
import { SceneView } from '../components/SceneView';
import { PropArtwork } from '../components/Props';
import { Thumbnail } from '../thumbnail/Thumbnail';
import { StickmanCharacter } from '../characters/presets';
import { HAND } from '../components/theme';
import demo from '../../templates/demo.json';
import { loadFonts } from './fonts';

loadFonts();
export interface SceneProps extends Record<string, unknown> {
  scene: Scene;
  settings: S;
  voice?: VoiceTake;
  index: number;
  total: number;
  prevTransition?: string;
}
const useResolved = ({ scene, settings, voice, index, total, prevTransition }: SceneProps) =>
  useMemo(
    () => resolveScene(scene, settings, voice, { index, total, prevTransition }),
    [scene, settings, voice, index, total, prevTransition],
  );
export const SceneComposition: React.FC<SceneProps> = (p) => {
  const f = useCurrentFrame(),
    { fps } = useVideoConfig();
  return <SceneView R={useResolved(p)} t={f / fps} />;
};
const sceneMeta: CalculateMetadataFunction<SceneProps> = ({ props }) => ({
  ...DIMENSIONS[props.settings.format],
  fps: props.settings.fps,
  durationInFrames: resolveScene(props.scene, props.settings, props.voice, props).frames,
});

export interface VideoProps extends Record<string, unknown> {
  project: Pick<Project, 'scenes' | 'settings' | 'voices'>;
  audio?: string;
}
const SceneFrame: React.FC<{ R: ReturnType<typeof resolveScene> }> = ({ R }) => {
  const f = useCurrentFrame(),
    { fps } = useVideoConfig();
  return <SceneView R={R} t={f / fps} />;
};
export const VideoComposition: React.FC<VideoProps> = ({ project, audio }) => {
  const v = useMemo(() => resolveVideo(project), [project]);
  return (
    <AbsoluteFill>
      {v.scenes.map((R, i) => (
        <Sequence key={R.scene.id} from={v.starts[i]} durationInFrames={R.frames}>
          <SceneFrame R={R} />
        </Sequence>
      ))}
      {audio && <Html5Audio src={/^(https?:|\/)/.test(audio) ? audio : staticFile(audio)} />}
    </AbsoluteFill>
  );
};
const videoMeta: CalculateMetadataFunction<VideoProps> = ({ props }) => ({
  ...DIMENSIONS[props.project.settings.format],
  fps: props.project.settings.fps,
  durationInFrames: Math.max(1, resolveVideo(props.project).frames),
});

export interface ThumbProps extends Record<string, unknown> {
  def: ThumbnailDef;
  W: number;
  H: number;
}
const ThumbComposition: React.FC<ThumbProps> = (p) => <Thumbnail {...p} />;

/** Contact sheets of the asset library: open these in Studio to browse everything that exists. */
type SheetKind = 'poses' | 'faces' | 'cast' | 'props' | 'costumes';
const Sheet: React.FC<{ kind: SheetKind }> = ({ kind }) => {
  const f = useCurrentFrame(),
    t = f / 30;
  const items =
    kind === 'poses'
      ? Object.keys(CHARACTER_ACTIONS).filter((a) => a !== 'exit' && a !== 'look')
      : kind === 'faces'
        ? [...EXPRESSIONS]
        : kind === 'cast'
          ? Object.keys(CAST)
          : kind === 'costumes'
            ? [...COSTUMES]
            : Object.keys(PROP_TYPES);
  const cols = kind === 'props' ? 15 : kind === 'cast' ? 4 : kind === 'poses' ? 10 : 7,
    rows = Math.ceil(items.length / cols),
    cw = 1920 / cols,
    ch = 1080 / rows;
  return (
    <AbsoluteFill style={{ background: '#FFFEFA' }}>
      <svg width={1920} height={1080}>
        {items.map((it, i) => (
          <g key={it} transform={`translate(${(i % cols) * cw} ${Math.floor(i / cols) * ch})`}>
            {kind === 'props' ? (
              <g transform={`translate(${cw / 2} ${ch - 27}) scale(${(ch - 38) / 108})`}>
                <PropArtwork
                  type={it}
                  t={t}
                  label={['token', 'card', 'sign', 'bubble', 'machine'].includes(it) ? 'hello' : undefined}
                />
              </g>
            ) : (
              <g
                transform={`translate(${cw / 2} ${kind === 'faces' || kind === 'costumes' ? ch * 1.85 : ch - 34}) scale(${kind === 'faces' || kind === 'costumes' ? ch / 380 : (ch - 60) / 540}) translate(-960 -880)`}
              >
                <StickmanCharacter
                  cast={kind === 'cast' ? it : 'stix'}
                  action={kind === 'poses' ? it : 'idle'}
                  expression={kind === 'faces' ? it : undefined}
                  costume={kind === 'costumes' ? it : undefined}
                  toX={['walk', 'run', 'sneak'].includes(it) ? 54 : undefined}
                  pointAt={it === 'point' ? 90 : undefined}
                />
              </g>
            )}
            <rect width={cw} height={ch} fill="none" stroke="#E5E5E5" />
            <rect x={2} y={ch - 24} width={cw - 4} height={22} fill="#fff" />
            <text x={cw / 2} y={ch - 7} textAnchor="middle" fontFamily={HAND} fontSize={20}>
              {it}
            </text>
          </g>
        ))}
      </svg>
    </AbsoluteFill>
  );
};

const project = demo as unknown as VideoProps['project'];
const settings = Settings.parse(project.settings);
const first = Scene.parse(project.scenes[0]);
export const Root: React.FC = () => (
  <>
    <Composition
      id="Video"
      component={VideoComposition}
      calculateMetadata={videoMeta}
      width={1920}
      height={1080}
      fps={30}
      durationInFrames={300}
      defaultProps={{
        project: { settings, scenes: project.scenes.map((s) => Scene.parse(s)), voices: project.voices ?? {} },
      }}
    />
    <Composition
      id="Scene"
      component={SceneComposition}
      calculateMetadata={sceneMeta}
      width={1920}
      height={1080}
      fps={30}
      durationInFrames={300}
      defaultProps={{ scene: first, settings, index: 0, total: 1 }}
    />
    <Composition
      id="Thumbnail"
      component={ThumbComposition}
      width={1280}
      height={720}
      fps={30}
      durationInFrames={1}
      calculateMetadata={({ props }) => ({ width: props.W, height: props.H })}
      defaultProps={{
        def: ThumbnailDef.parse({
          layout: 'big-face',
          headline: 'It just GUESSES?!',
          highlight: 'GUESSES',
          background: 'yellow',
          cast: 'stix',
          expression: 'shocked',
          pose: 'shock',
          prop: 'brain',
        }),
        W: 1280,
        H: 720,
      }}
    />
    {(['poses', 'faces', 'cast', 'props', 'costumes'] as SheetKind[]).map((kind) => (
      <Composition
        key={kind}
        id={`Library-${kind}`}
        component={Sheet}
        width={1920}
        height={1080}
        fps={30}
        durationInFrames={90}
        defaultProps={{ kind }}
      />
    ))}
  </>
);
