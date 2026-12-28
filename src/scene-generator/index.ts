import { isNepali } from '../core/language';
import { z } from 'zod';
import { pool, type Report } from '../core/progress';
import { Scene, SceneVisual, type ScriptDraft, type Settings } from '../core/schema';
import { askJson, brain, UnusableReply } from '../scriptwriter/llm';
import { heuristicVisual } from './heuristic';
import { directorSystem } from './prompt';
import { normalizeScene, sceneProblems } from './validate';

export type Words = Pick<Scene, 'id' | 'lines' | 'purpose' | 'visual' | 'claims'>;
export interface DirectOptions {
  only?: string[];
  notes?: Record<string, string>;
  current?: Record<string, Scene>;
  format: Settings['format'];
}
const narration = (s: Words) =>
  s.lines
    .map(
      (l) =>
        (l.speaker === 'narrator' ? `"${l.text}"` : `[${l.speaker}] "${l.text}"`) +
        (l.emotion !== 'neutral' ? ` (${l.emotion})` : ''),
    )
    .join(' ');
const NEPALI = `This video is in Nepali. Every word the viewer sees (texts, labels, titles and items of diagrams, speech and signs) is in Nepali, in Devanagari script, short and natural. Digits are fine on screen. Cues that quote the narration are copied from it letter for letter, in Devanagari. "visual", ids and every fixed choice stay in English.\n\n`;
const Batch = z.object({ scenes: z.array(SceneVisual).min(1) });
const visualOnly = (s: Scene) => {
  const { lines, purpose, claims, ...v } = s;
  void lines;
  void purpose;
  void claims;
  return JSON.stringify(v, (_k, x) => (x === null || (Array.isArray(x) && !x.length) ? undefined : x));
};

/** Direct scenes in small parallel batches. Every batch sees the full script, so continuity survives. */
export async function directScenes(
  script: Pick<ScriptDraft, 'title' | 'bigIdea'>,
  words: Words[],
  settings: Settings,
  o: DirectOptions,
  report: Report,
): Promise<Scene[]> {
  const todo = words.filter((w) => !o.only || o.only.includes(w.id));
  const merge = (w: Words, v: SceneVisual) =>
    Scene.parse({ ...v, id: w.id, lines: w.lines, purpose: w.purpose, claims: w.claims, visual: v.visual || w.visual });
  if (brain() === 'offline')
    return todo.map((w) => normalizeScene(merge(w, heuristicVisual(w, words.indexOf(w))), settings));
  const size = todo.length <= 6 ? 3 : 4,
    batches: Words[][] = [];
  for (let i = 0; i < todo.length; i += size) batches.push(todo.slice(i, i + size));
  const all = words
    .map(
      (w, i) =>
        `${w.id} (${w.purpose}${i ? '' : ', first frame of the video'}): ${narration(w)}\n   visual idea: ${w.visual}`,
    )
    .join('\n');
  let done = 0;
  report({ stage: 'scenes', message: `Directing ${todo.length} scene${todo.length === 1 ? '' : 's'}`, percent: 0 });
  const out = await pool(batches, 4, async (b) => {
    const ids = b.map((w) => w.id);
    const prompt = `${isNepali(all) ? NEPALI : ''}VIDEO: ${script.title}\nBig idea: ${script.bigIdea}\n\nFULL SCRIPT, for continuity\n${all}\n\n${
      ids.some((id) => o.current?.[id])
        ? `CURRENT VERSION of the scenes to change\n${ids
            .filter((id) => o.current?.[id])
            .map((id) => visualOnly(o.current![id]))
            .join('\n')}\n\n`
        : ''
    }Direct these scenes: ${ids.join(', ')}\n${b.map((w) => `${w.id}: ${narration(w)}${o.notes?.[w.id] ? `\n   REQUESTED CHANGE: ${o.notes[w.id]}` : ''}`).join('\n')}\n${o.notes ? 'Make the requested change clearly visible. Keep whatever the change does not touch.\n' : ''}JSON shape: {"scenes": [...]} with exactly ${ids.length} scene${ids.length === 1 ? '' : 's'}, using those ids.`;
    let got: SceneVisual[] = [];
    try {
      got = (
        await askJson(Batch, { system: directorSystem(settings.format), prompt, effort: 'medium' }, (v) => {
          const missing = ids.filter((id) => !v.scenes.some((s) => s.id === id)).map((id) => `scene ${id} is missing`);
          return [
            ...missing,
            ...v.scenes.flatMap((s) => {
              const w = b.find((q) => q.id === s.id);
              return w ? sceneProblems(merge(w, s)) : [];
            }),
          ].slice(0, 14);
        })
      ).scenes;
    } catch (e) {
      // A lost connection or a usage limit stops the job so it can be resumed. Only an unusable answer gets a stand-in.
      if (!(e instanceof UnusableReply)) throw e;
      report({
        stage: 'scenes',
        level: 'warn',
        message: `${ids.join(', ')}: ${(e as Error).message.slice(0, 200)}. A basic version was used; regenerate with: npm run scene -- --id <number> --regenerate`,
      });
    }
    const scenes = b.map((w) => {
      const v = got.find((g) => g.id === w.id),
        fallback = o.current?.[w.id];
      return v || !fallback ? normalizeScene(merge(w, v ?? heuristicVisual(w, words.indexOf(w))), settings) : fallback;
    });
    done += b.length;
    report({ stage: 'scenes', message: `Directed ${ids.join(', ')}`, percent: done / todo.length });
    return scenes;
  });
  return out.flat();
}
export { normalizeScene, sceneProblems } from './validate';
