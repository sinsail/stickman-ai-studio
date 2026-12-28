/** Plain-English editing. A plan names the affected scenes; everything else is left exactly as it was. */
import { z } from 'zod';
import { CAST, EMOTIONS, MOODS, PURPOSES } from '../core/catalog';
import type { Report } from '../core/progress';
import { Line, Project, Research, Scene, Settings } from '../core/schema';
import { Cancelled } from '../core/job';
import { commitProject, history, saveProject } from '../core/store';
import { resolveVideo } from '../animation-engine/resolve';
import { directScenes, type Words } from '../scene-generator';
import { askJson, brain } from '../scriptwriter/llm';
import { audienceNote } from '../storytelling/audience';
import { factSheet } from '../research';
import { currentReview, reviewScript } from '../storytelling/review';
import { ensureVoices } from '../voiceover';
import { creatorGuide } from '../storytelling/guide';
import { claimsToBeExpert, openingProblems } from '../storytelling/structure';
import { quickEdit } from './rules';

const maybe = <T extends z.ZodTypeAny>(s: T) => s.nullish().transform((v) => v ?? undefined);
const Patch = z.object({
  subtitles: maybe(z.object({ show: maybe(z.boolean()), scale: maybe(z.number()) })),
  tempo: maybe(z.number()),
  expressiveness: maybe(z.number()),
  backgroundDetail: maybe(z.enum(['none', 'simple', 'full'])),
  style: maybe(z.enum(['classic', 'notebook', 'pastel', 'bold'])),
  voice: maybe(z.object({ narrator: maybe(z.string()), speed: maybe(z.number()) })),
  audio: maybe(z.object({ music: maybe(z.number()), sfx: maybe(z.number()), mood: maybe(z.enum(MOODS)) })),
});
const Op = z.object({
  op: z.enum(['restage', 'rewrite', 'insert', 'delete', 'move']),
  id: maybe(z.string()),
  after: maybe(z.string()),
  purpose: maybe(z.enum(PURPOSES)),
  lines: maybe(z.array(Line)),
  claims: maybe(Scene.shape.claims),
  direction: z
    .string()
    .nullish()
    .transform((v) => v ?? ''),
});
const Plan = z.object({ summary: z.string(), settings: maybe(Patch), ops: z.array(Op).default([]) });
type Plan = z.infer<typeof Plan>;

const SYSTEM = `You are the edit supervisor of a stickman explainer studio. You turn a creator's request into the smallest set of changes that fully delivers it. The creator has no editing experience, so interpret the intent, not only the words.

You can change settings (they affect the whole video) and scenes:
- restage: keep the words, change what is seen. "direction" tells the animator what to do.
- rewrite: new "lines" and a "direction". Use it when the narration should change.
- insert: a new scene after scene "after" (or "start"), with "purpose", "lines" and "direction".
- delete, or move ("id" goes after "after").

Rules
- Touch only the scenes the request is about. A request for the whole video to be "more engaging" or "funnier" means the 3 to 5 scenes where a change helps most, not all of them.
- "Direction" is concrete: who does what, when, and what the joke or metaphor is.
- Keep the facts true and the story flowing into the next scene. Lines are written for the ear, spelled as spoken.
- For every rewrite and insert list its factual claims. "verified" needs the number of the research fact that states it; anything else is "general-knowledge" and will be shown to the creator as unverified. Prefer facts from the research.
- The very first line of the video is also its first subtitle, shown large. If you change it: one complete sentence, 12 words at most, that makes someone stop even with the sound off, plus "punch", the 1 to 3 words in a row that carry the surprise, copied exactly from it. No other line has "punch".
- Use settings only for requests about the look, speed, sound or subtitles of the whole video.
- A new analogy must fit the video's running thread.
- Scenes are numbered by position. Always answer with their ids.`;

export interface EditResult {
  project: Project;
  summary: string;
  changed: string[];
  removed: string[];
  everyScene: boolean;
  version: number;
}
export async function editProject(before: Project, request: string, report: Report): Promise<EditResult> {
  const p: Project = structuredClone(before),
    quick = quickEdit(request);
  if (quick) {
    quick.apply(p.settings);
    p.settings = Settings.parse(p.settings);
    return done(p, before, quick.say, request, report);
  }
  if (brain() === 'offline')
    throw new Error(
      'That edit needs Claude. Without it you can change subtitles, music, sound effects, voice speed, animation speed, expressiveness, backgrounds and style for the whole video.',
    );
  report({ stage: 'edit', message: 'Working out which scenes to change' });
  const plan = await askJson(
    Plan,
    {
      system: [SYSTEM, creatorGuide()].filter(Boolean).join('\n\n'),
      prompt: `${describe(p)}\n\nWHO IT IS FOR\n${audienceNote(p.input)}\n\nREQUEST FROM THE CREATOR\n${request}\n\n${p.research ? `${factSheet(p.research)}\n\n` : ''}Current settings: ${JSON.stringify(p.settings)}\nSettings you may change: subtitles.show, subtitles.scale (0.5-2.2), tempo (animation speed 0.5-2), expressiveness (0.4-1.8), backgroundDetail (none, simple, full), style (classic, notebook, pastel, bold), voice.speed (0.6-1.6), audio.music (0-1), audio.sfx (0-1.5), audio.mood (${MOODS.join(', ')})\nSpeakers: narrator, ${Object.keys(CAST).join(', ')}. Emotions: ${EMOTIONS.join(', ')}. Purposes: ${PURPOSES.join(', ')}\nJSON shape: {"summary": "one or two plain sentences telling the creator what changes", "settings": {}, "ops": [{"op": "", "id": "", "after": "", "purpose": "", "lines": [{"speaker": "narrator", "text": "", "emotion": "", "pause": 0, "punch": ""}], "claims": [{"text": "", "kind": "verified|general-knowledge|analogy", "fact": "F1"}], "direction": ""}]}. Leave out fields you do not need.`,
      effort: 'medium',
    },
    (v) => check(v, p),
  );
  await applyPlan(p, plan, report);
  return done(p, before, plan.summary, request, report);
}
function check(v: Plan, p: Project): string[] {
  const ids = new Set(p.scenes.map((s) => s.id)),
    out: string[] = [];
  for (const o of v.ops) {
    if (o.op !== 'insert' && !ids.has(o.id ?? '')) out.push(`${o.op}: there is no scene "${o.id}"`);
    if (['insert', 'move'].includes(o.op) && o.after !== 'start' && !ids.has(o.after ?? ''))
      out.push(`${o.op}: "after" must be a scene id or "start"`);
    if (['insert', 'rewrite'].includes(o.op) && !o.lines?.length) out.push(`${o.op} needs "lines"`);
    if (o.lines) out.push(...claimsToBeExpert([{ lines: o.lines }]));
  }
  const opens = v.ops.find(
    (o) => (o.op === 'rewrite' && o.id === p.scenes[0]?.id) || (o.op === 'insert' && o.after === 'start'),
  );
  if (opens?.lines?.length) out.push(...openingProblems([{ lines: opens.lines }]));
  if (!v.ops.length && !Object.values(v.settings ?? {}).some((x) => x !== undefined))
    out.push('The plan changes nothing.');
  return out;
}
export function describe(p: Project) {
  const v = resolveVideo(p),
    f = (n: number) => `${Math.floor(n / 60)}:${String(Math.floor(n % 60)).padStart(2, '0')}`;
  return `VIDEO: ${p.script.title} (${p.settings.format}, ${f(v.seconds)})\nBig idea: ${p.script.bigIdea}\nSCENES\n${p.scenes.map((s, i) => `Scene ${i + 1}, id ${s.id}, ${f(v.starts[i] / p.settings.fps)}-${f((v.starts[i] + v.scenes[i].frames) / p.settings.fps)}, ${s.purpose}\n  words: ${s.lines.map((l) => `[${l.speaker}, ${l.emotion}] ${l.text}`).join(' ')}\n  on screen: ${s.visual}`).join('\n')}`;
}
async function applyPlan(p: Project, plan: Plan, report: Report) {
  const patch = plan.settings;
  if (patch) {
    const s = p.settings,
      clean = <T extends object>(o?: T) =>
        Object.fromEntries(Object.entries(o ?? {}).filter(([, v]) => v !== undefined));
    const { subtitles, voice, audio, ...flat } = patch;
    const next = Settings.safeParse({
      ...s,
      ...clean(flat),
      subtitles: { ...s.subtitles, ...clean(subtitles) },
      voice: { ...s.voice, ...clean(voice) },
      audio: { ...s.audio, ...clean(audio) },
    });
    if (next.success) p.settings = next.data;
    else report({ stage: 'edit', level: 'warn', message: 'A settings change was out of range and was skipped.' });
  }
  const current = Object.fromEntries(p.scenes.map((s) => [s.id, s])),
    words: Words[] = p.scenes.map(({ id, lines, purpose, visual, claims }) => ({ id, lines, purpose, visual, claims })),
    notes: Record<string, string> = {};
  let n = Math.max(0, ...p.scenes.map((s) => Number(s.id.replace(/\D/g, '')) || 0));
  const place = (w: Words, after?: string) =>
    words.splice(after === 'start' ? 0 : words.findIndex((x) => x.id === after) + 1, 0, w);
  for (const o of plan.ops) {
    const i = words.findIndex((w) => w.id === o.id);
    if (o.op === 'delete') {
      if (words.length > 1 && i >= 0) words.splice(i, 1);
    } else if (o.op === 'move') {
      if (i >= 0 && o.after !== o.id) place(words.splice(i, 1)[0], o.after);
    } else if (o.op === 'insert') {
      const id = `s${String(++n).padStart(2, '0')}`;
      place(
        { id, purpose: o.purpose ?? 'interrupt', lines: o.lines!, visual: o.direction, claims: o.claims ?? [] },
        o.after,
      );
      notes[id] = o.direction || 'New scene.';
    } else if (i >= 0) {
      if (o.op === 'rewrite')
        words[i] = { ...words[i], lines: o.lines!, claims: o.claims ?? [], visual: o.direction || words[i].visual };
      notes[o.id!] = [notes[o.id!], o.direction].filter(Boolean).join(' ') || 'Match the new words.';
    }
  }
  const only = Object.keys(notes).filter((id) => words.some((w) => w.id === id));
  const fresh = only.length
    ? await directScenes(p.script, words, p.settings, { only, notes, current, format: p.settings.format }, report)
    : [];
  p.scenes = words.map((w) => {
    const s = fresh.find((x) => x.id === w.id);
    return s ? { ...s, take: current[w.id]?.take ?? 0 } : current[w.id];
  });
}
/** Record what changed, and only then keep the edit, so stopping halfway leaves the video as it was. */
async function done(p: Project, before: Project, summary: string, note: string, report: Report): Promise<EditResult> {
  let silent: unknown;
  try {
    await ensureVoices(p, report);
  } catch (e) {
    if (e instanceof Cancelled) throw e;
    // The new scenes cost time and perhaps money, so they are kept even when the voice fails.
    silent = e;
  }
  const old = new Map(before.scenes.map((s) => [s.id, JSON.stringify(s)])),
    changed = p.scenes.filter((s) => old.get(s.id) !== JSON.stringify(s)).map((s) => s.id);
  const removed = before.scenes.filter((s) => !p.scenes.some((q) => q.id === s.id)).map((s) => s.id);
  const look = (s: Settings) => {
    const { audio, ...r } = s;
    void audio;
    return JSON.stringify(r);
  };
  if (p.status !== 'draft') p.status = 'draft';
  const version = commitProject(p, note);
  if (silent) throw silent;
  return {
    project: p,
    summary,
    changed,
    removed,
    everyScene: look(before.settings) !== look(p.settings),
    version,
  };
}
/** Fresh take on one scene, optionally steered. */
export async function regenerateScene(
  before: Project,
  id: string,
  instruction: string,
  report: Report,
): Promise<EditResult> {
  const p: Project = structuredClone(before),
    cur = p.scenes.find((s) => s.id === id);
  if (!cur) throw new Error(`No scene "${id}".`);
  if (brain() === 'offline') throw new Error('Regenerating a scene needs Claude (an API key or Claude Code).');
  const words = p.scenes.map(({ lines, purpose, visual, claims, ...s }) => ({
    id: s.id,
    lines,
    purpose,
    visual,
    claims,
  }));
  const [fresh]: Scene[] = await directScenes(
    p.script,
    words,
    p.settings,
    {
      only: [id],
      notes: {
        [id]:
          instruction ||
          'Take a completely different visual approach: another setting, another metaphor, better acting.',
      },
      current: { [id]: cur },
      format: p.settings.format,
    },
    report,
  );
  p.scenes = p.scenes.map((s) => (s.id === id ? { ...fresh, take: cur.take } : s));
  return done(
    p,
    before,
    `Scene ${before.scenes.indexOf(before.scenes.find((s) => s.id === id)!) + 1} has a new version.`,
    `Regenerate ${id}${instruction ? `: ${instruction}` : ''}`,
    report,
  );
}
export type { Scene };
/** Repair what the fact checker and the first-time viewer found. Only the scenes that got better are changed. */
export async function improveScript(before: Project, report: Report): Promise<EditResult> {
  if (brain() === 'offline') throw new Error('Repairing the script needs Claude (Claude Code or an API key).');
  const p: Project = structuredClone(before),
    read = currentReview(p);
  const { script, research, review } = await reviewScript(
    {
      script: { ...p.script, scenes: p.scenes },
      research: p.research ?? Research.parse({}),
      input: p.input,
      format: p.settings.format,
      narrator: p.settings.voice.narrator,
    },
    report,
    { known: read && !read.changed.length ? p.review : undefined },
  );
  p.review = review;
  const ops = [...new Set(review.fixed.map((f) => f.scene))].map((id): Plan['ops'][number] => {
    const s = script.scenes.find((x) => x.id === id),
      op = { id, after: undefined, purpose: undefined };
    return s
      ? { ...op, op: 'rewrite', lines: s.lines, claims: s.claims, direction: s.visual }
      : { ...op, op: 'delete', lines: undefined, claims: undefined, direction: '' };
  });
  if (!ops.length) {
    saveProject(p);
    return {
      project: p,
      summary: 'No scene could be made better than it is. The notes are under Checks.',
      changed: [],
      removed: [],
      everyScene: false,
      version: history(p.id).cursor,
    };
  }
  p.research = research;
  await applyPlan(p, { summary: '', settings: undefined, ops }, report);
  p.script.chapters = script.chapters;
  const cut = ops.filter((o) => o.op === 'delete').length,
    said = [ops.length - cut && `${ops.length - cut} rewritten`, cut && `${cut} cut`].filter(Boolean).join(', ');
  return done(
    p,
    before,
    `Scenes improved: ${said}. Undo brings the old version back.`,
    'Repaired what the script check found',
    report,
  );
}
/** Open the video with another of the three hooks written for it. */
export async function useHook(before: Project, index: number, report: Report): Promise<EditResult> {
  const hook = before.script.hooks[index];
  if (!hook) throw new Error('There is no such hook.');
  if (index === before.script.chosenHook) throw new Error('The video already opens with that hook.');
  const p = structuredClone(before);
  p.script.chosenHook = index;
  return editProject(
    p,
    `Rewrite scene 1 so the video opens with this hook instead, word for word: "${hook.text}"${hook.visual ? ` Visual idea: ${hook.visual}.` : ''} Keep scene 1 about as long as it is now. Change scene 2 only if it no longer follows on.`,
    report,
  );
}
