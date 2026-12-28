import { LANGUAGE_IDS } from './language';
import { z } from 'zod';
import { AGE_IDS } from '../storytelling/audience';
import { APPROACH_IDS } from '../storytelling/formats';
import { BACKGROUNDS, EMOTIONS, MOODS, PURPOSES, SFX, TEXT_POSITIONS, TEXT_STYLES, TRANSITIONS } from './catalog';

/** LLM output is forgiving on the way in: optional fields get defaults, bad enum values fall back. */
const opt = <T extends z.ZodTypeAny>(s: T) => s.nullish().transform((v) => v ?? undefined);
const pick = <T extends readonly [string, ...string[]]>(values: T, fallback: T[number]) =>
  z.preprocess(
    (v) => (typeof v === 'string' && (values as readonly string[]).includes(v) ? v : fallback),
    z.enum(values),
  );
const cue = z.preprocess((v) => (v === null || v === undefined || v === '' ? 'start' : String(v)), z.string());
const target = z.union([z.string(), z.number()]);

export const Line = z.object({
  speaker: z.string().default('narrator'),
  text: z.string().min(1),
  emotion: pick(EMOTIONS, 'neutral').default('neutral'),
  pause: z.number().min(0).max(3).catch(0).default(0),
  /** Opening line only: the words highlighted in the large subtitle. */
  punch: z.string().optional().catch(undefined),
});
export type Line = z.infer<typeof Line>;

export const CharacterDef = z.object({
  id: z.string(),
  cast: z.string().default('stix'),
  x: z.number().default(50),
  scale: z.number().min(0.3).max(2).catch(1).default(1),
  facing: pick(['left', 'right'], 'right').default('right'),
  enter: pick(['none', 'walk-left', 'walk-right', 'run-left', 'run-right', 'drop', 'pop', 'rise'], 'none').default(
    'none',
  ),
  enterAt: cue.default('start'),
  expression: opt(z.string()),
  costume: opt(z.string()),
});
export type CharacterDef = z.infer<typeof CharacterDef>;

export const Shape = z.object({
  kind: z.enum(['path', 'circle', 'ellipse', 'rect', 'line', 'text']),
  d: opt(z.string()),
  cx: opt(z.number()),
  cy: opt(z.number()),
  r: opt(z.number()),
  rx: opt(z.number()),
  ry: opt(z.number()),
  x: opt(z.number()),
  y: opt(z.number()),
  w: opt(z.number()),
  h: opt(z.number()),
  x1: opt(z.number()),
  y1: opt(z.number()),
  x2: opt(z.number()),
  y2: opt(z.number()),
  text: opt(z.string()),
  size: opt(z.number()),
  fill: opt(z.string()),
  stroke: opt(z.string()),
  strokeWidth: opt(z.number()),
});
export type Shape = z.infer<typeof Shape>;

export const PropDef = z.object({
  id: z.string(),
  type: z.string(),
  x: z.number().default(50),
  y: z.number().default(0),
  size: z
    .union([z.enum(['tiny', 'small', 'medium', 'large', 'huge']), z.number()])
    .catch('medium')
    .default('medium'),
  color: opt(z.string()),
  label: opt(z.string()),
  count: z.number().int().min(1).max(60).catch(1).default(1),
  layout: pick(['pile', 'row', 'grid', 'stack', 'scatter'], 'pile').default('pile'),
  enter: opt(cue),
  enterStyle: pick(['none', 'pop', 'drop', 'rise', 'slide-left', 'slide-right', 'fade'], 'pop').default('pop'),
  layer: pick(['back', 'front'], 'back').default('back'),
  fill: opt(z.number()),
  shapes: opt(z.array(Shape)),
});
export type PropDef = z.infer<typeof PropDef>;

export const DiagramItem = z.object({
  label: z.preprocess((v) => (v == null ? '' : String(v)), z.string()).default(''),
  value: opt(z.number()),
  note: opt(z.string()),
  icon: opt(z.string()),
  color: opt(z.string()),
  at: opt(cue),
});
export const DiagramDef = z.object({
  id: z.string(),
  type: z.string(),
  title: opt(z.string()),
  area: pick(['left', 'right', 'center', 'full'], 'right').default('right'),
  items: z.array(DiagramItem).default([]),
  unit: opt(z.string()),
  enter: cue.default('start'),
  until: opt(cue),
});
export type DiagramDef = z.infer<typeof DiagramDef>;

export const TextDef = z.object({
  id: z.string(),
  text: z.string(),
  style: pick(TEXT_STYLES, 'label').default('label'),
  pos: pick(TEXT_POSITIONS, 'top').default('top'),
  at: cue.default('start'),
  until: opt(cue),
  color: opt(z.string()),
});
export type TextDef = z.infer<typeof TextDef>;

export const Action = z.object({
  at: cue.default('start'),
  target: z.preprocess((v) => String(v ?? ''), z.string()),
  do: z.preprocess(
    (v) =>
      String(v ?? '')
        .toLowerCase()
        .trim(),
    z.string(),
  ),
  to: opt(target),
  y: opt(z.number()),
  text: opt(z.string()),
  into: opt(z.string()),
  style: opt(z.string()),
  expression: opt(z.string()),
  amount: opt(z.number()),
  value: opt(z.number()),
  color: opt(z.string()),
  /** Never zero: an action of no length would divide by it. */
  dur: opt(z.number().transform((v) => Math.max(0.05, v))),
});
export type Action = z.infer<typeof Action>;

export const SfxCue = z.object({
  at: cue.default('start'),
  sound: pick(SFX, 'pop'),
  volume: z.number().min(0).max(1.5).catch(1).default(1),
});

export const Scene = z.object({
  id: z.string(),
  purpose: pick(PURPOSES, 'explanation').default('explanation'),
  visual: z.string().default(''),
  lines: z.array(Line).min(1),
  background: z
    .object({ type: pick(BACKGROUNDS, 'plain').default('plain'), tint: opt(z.string()) })
    .default({ type: 'plain', tint: undefined }),
  characters: z.array(CharacterDef).default([]),
  props: z.array(PropDef).default([]),
  diagrams: z.array(DiagramDef).default([]),
  texts: z.array(TextDef).default([]),
  timeline: z.array(Action).default([]),
  sfx: z.array(SfxCue).default([]),
  transition: pick(TRANSITIONS, 'wipe').default('wipe'),
  /** Seconds held after the last word. */
  hold: z.number().min(0).max(4).catch(0.35).default(0.35),
  /** Which reading of the words is used. Raised by "Say it differently". */
  take: z.number().int().min(0).catch(0).default(0),
  /** Facts used here, and whether the visual is an analogy rather than a literal claim. */
  claims: z
    .array(
      z.object({
        text: z.string(),
        kind: pick(['verified', 'general-knowledge', 'analogy'], 'general-knowledge'),
        source: opt(z.string()),
        /** The numbered research fact behind it, such as F3. */
        fact: opt(z.string()),
      }),
    )
    .default([]),
});
export type Scene = z.infer<typeof Scene>;

/** What the director model returns per scene (words are fixed by the script stage). */
export const SceneVisual = Scene.omit({ lines: true, purpose: true, claims: true });

export const ScriptScene = z.object({
  id: z.string().default(''),
  purpose: pick(PURPOSES, 'explanation'),
  lines: z.array(Line).min(1),
  visual: z.string().default(''),
  claims: Scene.shape.claims,
});
export type ScriptScene = z.infer<typeof ScriptScene>;
export type SceneVisual = z.infer<typeof SceneVisual>;
export const Hook = z.object({ style: z.string().default(''), text: z.string(), visual: z.string().default('') });
export const ScriptDraft = z.object({
  title: z.string(),
  altTitles: z.array(z.string()).default([]),
  bigIdea: z.string().default(''),
  hooks: z.array(Hook).min(3),
  chosenHook: z.number().int().min(0).max(2).catch(0).default(0),
  musicMood: pick(MOODS, 'playful').default('playful'),
  musicNotes: z.string().default(''),
  description: z.string().default(''),
  tags: z.array(z.string()).default([]),
  hashtags: z.array(z.string()).default([]),
  /** Chapter titles of a long video, each with the id of its first scene. */
  chapters: z.array(z.object({ title: z.string(), scene: z.string() })).default([]),
  scenes: z.array(ScriptScene).min(2),
});
export type ScriptDraft = z.infer<typeof ScriptDraft>;

export const Research = z.object({
  summary: z.string().default(''),
  coreQuestion: z.string().default(''),
  facts: z
    .array(
      z.object({
        text: z.string(),
        source: opt(z.string()),
        confidence: pick(['source', 'web', 'general-knowledge'], 'general-knowledge'),
        /** About the study itself, when there is one. */
        authors: opt(z.string()),
        year: opt(z.coerce.string()),
        measured: opt(z.string()),
        limits: opt(z.string()),
      }),
    )
    .default([]),
  misconceptions: z.array(z.string()).default([]),
  analogies: z.array(z.string()).default([]),
  surprising: z.array(z.string()).default([]),
  sources: z.array(z.object({ title: z.string().default(''), url: z.string().default('') })).default([]),
});
export type Research = z.infer<typeof Research>;

export const ThumbnailDef = z.object({
  layout: pick(['big-face', 'point', 'versus', 'tiny-vs-huge'], 'big-face').default('big-face'),
  headline: z.string(),
  highlight: opt(z.string()),
  background: z.string().default('yellow'),
  cast: z.string().default('stix'),
  expression: z.string().default('shocked'),
  pose: z.string().default('shock'),
  costume: opt(z.string()),
  prop: z.string().default('question'),
  propLabel: opt(z.string()),
  prop2: opt(z.string()),
  prop2Label: opt(z.string()),
  idea: z.string().default(''),
});
export type ThumbnailDef = z.infer<typeof ThumbnailDef>;

export const Settings = z.object({
  format: z.enum(['short', 'long']).default('long'),
  fps: z.number().default(30),
  style: z.enum(['classic', 'notebook', 'pastel', 'bold']).default('classic'),
  subtitles: z
    .object({ show: z.boolean().default(true), scale: z.number().min(0.5).max(2.2).default(1) })
    .default({ show: true, scale: 1 }),
  /** Animation speed multiplier. */
  tempo: z.number().min(0.5).max(2).default(1),
  /** How far poses and faces push away from neutral. */
  expressiveness: z.number().min(0.4).max(1.8).default(1),
  backgroundDetail: z.enum(['none', 'simple', 'full']).default('full'),
  lineBoil: z.boolean().default(true),
  voice: z
    .object({
      provider: z.enum(['auto', 'elevenlabs', 'kokoro', 'silent', 'recording']).default('auto'),
      narrator: z.string().default(''),
      speed: z.number().min(0.6).max(1.6).default(1),
    })
    .default({ provider: 'auto', narrator: '', speed: 1 }),
  audio: z
    .object({
      music: z.number().min(0).max(1).default(0.5),
      sfx: z.number().min(0).max(1.5).default(0.8),
      mood: pick(MOODS, 'playful').default('playful'),
    })
    .default({ music: 0.5, sfx: 0.8, mood: 'playful' }),
});
export type Settings = z.infer<typeof Settings>;

export const Word = z.object({ w: z.string(), s: z.number(), e: z.number(), line: z.number().default(0) });
export type Word = z.infer<typeof Word>;
export const VoiceTake = z.object({
  hash: z.string(),
  file: z.string().nullable(),
  duration: z.number(),
  words: z.array(Word),
  provider: z.string(),
  aligned: z.enum(['model', 'provider', 'estimate']).default('estimate'),
  confidence: z.number().default(0),
});
export type VoiceTake = z.infer<typeof VoiceTake>;

export const ProjectInput = z.object({
  topic: z.string().default(''),
  /** "example.com/article" works as well as the full address. */
  url: opt(z.string().transform((u) => (/^[a-z]+:/i.test(u) || !u ? u : `https://${u}`))),
  sourceFiles: z.array(z.string()).default([]),
  language: z.enum(LANGUAGE_IDS).default('en'),
  age: z.enum(AGE_IDS).default('everyone'),
  audience: z.string().default('curious beginners'),
  /** The creator's own opinion, story or example, in their words. */
  take: z.string().max(4000).default(''),
  /** What the owner chose from the pitch. */
  approach: opt(z.enum(APPROACH_IDS)),
  angle: z.string().default(''),
  question: z.string().default(''),
  title: z.string().default(''),
  duration: z.number().default(480),
  tone: z.string().default('plain, warm, curious'),
  complexity: z.enum(['simple', 'medium', 'deep']).default('simple'),
});
export type ProjectInput = z.infer<typeof ProjectInput>;

/** A clip under 45 seconds that stands on its own. */
export const ShortIdea = z.object({ title: z.string().min(1), hook: z.string().min(1), script: z.string().min(1) });
export type ShortIdea = z.infer<typeof ShortIdea>;

/** What two readers found: one compares the script with its sources, one watches it for the first time. */
export const Review = z.object({
  at: z.string(),
  facts: z
    .array(
      z.object({
        scene: z.string(),
        says: z.string(),
        /** confirmed: the quoted words were found on the page. unproven: nobody showed that it is wrong, or right. */
        state: z.enum(['confirmed', 'unproven', 'common', 'problem']),
        link: z.string().default(''),
        quote: z.string().default(''),
        note: z.string().default(''),
      }),
    )
    .default([]),
  scenes: z
    .array(
      z.object({
        scene: z.string(),
        /** 5: would tell a friend, 4: wants the next scene, 3: stays, 2: drifts off, 1: leaves. */
        pull: z.number().int().min(1).max(5),
        why: z.string().default(''),
        lost: z.string().default(''),
        /** Identifies the words that were read, so a later edit shows. */
        words: z.string(),
      }),
    )
    .default([]),
  /** The title's question, answered by someone who only knows the script. */
  takeaway: z.string().default(''),
  answered: z.boolean().default(true),
  fixed: z.array(z.object({ scene: z.string(), why: z.string() })).default([]),
});
export type Review = z.infer<typeof Review>;

export const Project = z.object({
  id: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  status: z.enum(['draft', 'previewed', 'rendered', 'approved']).default('draft'),
  writer: z.string().default('unknown'),
  input: ProjectInput,
  settings: Settings,
  research: Research.optional(),
  script: ScriptDraft.omit({ scenes: true }),
  scenes: z.array(Scene),
  voices: z.record(z.string(), VoiceTake).default({}),
  thumbnails: z.array(ThumbnailDef).default([]),
  /** The character who hosted, so results compare like with like. */
  host: z.string().default('stix'),
  /** The final checklist, as it went when the script was written. */
  checks: z
    .array(z.object({ name: z.string(), state: z.enum(['pass', 'fixed', 'look']), note: z.string() }))
    .default([]),
  review: Review.optional(),
  shorts: z.array(ShortIdea).default([]),
});
export type Project = z.infer<typeof Project>;

export const DIMENSIONS = { short: { width: 1080, height: 1920 }, long: { width: 1920, height: 1080 } } as const;
export const DURATIONS = [30, 60, 180, 300, 480, 600, 900, 1200] as const;
export const sceneText = (s: Pick<Scene, 'lines'>) => s.lines.map((l) => l.text).join(' ');
