/** Without Claude, a supplied text can still become a rough draft by picking out its strongest sentences. */
import { ScriptDraft, type ProjectInput, type Settings } from '../core/schema';
import type { Source } from '../research';
import { planFor } from '../storytelling/structure';
const STOP = new Set(
  'the a an and or but of to in on for with is are was were be been it its this that these those as at by from has have had not they their you your we our he she his her will can which who what when how than then also more most other some such into over about after before'.split(
    ' ',
  ),
);
export function draftFromText(input: ProjectInput, settings: Settings, sources: Source[]): ScriptDraft {
  const text = sources.map((s) => s.text).join('\n'),
    title = input.topic || sources[0].title,
    plan = planFor(input.duration, settings.format, settings.voice.narrator);
  const sents =
    text
      .replace(/\s+/g, ' ')
      .match(/[^.!?]+[.!?]+(?=\s|$)/g)
      ?.map((s) => s.trim())
      .filter((s) => {
        const n = s.split(' ').length;
        return n >= 5 && n <= 32;
      }) ?? [];
  if (sents.length < 4) throw new Error('The source is too short to draft from without Claude.');
  const freq = new Map<string, number>();
  for (const w of text.toLowerCase().match(/[a-z]{3,}/g) ?? []) if (!STOP.has(w)) freq.set(w, (freq.get(w) ?? 0) + 1);
  const score = (s: string) => {
    const w = s.toLowerCase().match(/[a-z]{3,}/g) ?? [];
    return w.reduce((n, x) => n + (freq.get(x) ?? 0), 0) / (w.length + 4) + (/\d/.test(s) ? 1.5 : 0);
  };
  const ranked = sents.map((s, i) => ({ s, i, k: score(s) })).sort((a, b) => b.k - a.k),
    chosen: typeof ranked = [];
  let n = 14;
  for (const r of ranked) {
    const w = r.s.split(' ').length;
    if (n + w > plan.words) continue;
    chosen.push(r);
    n += w;
  }
  chosen.sort((a, b) => a.i - b.i);
  const line = (t: string, emotion = 'neutral') => [{ speaker: 'narrator', text: t, emotion, pause: 0 }],
    hook = `Here is what most explanations of ${title} leave out.`;
  const body = chosen.map((c, i) => ({
    id: '',
    purpose: i === 0 ? 'setup' : i === chosen.length - 1 ? 'payoff' : 'explanation',
    lines: line(c.s, i % 3 === 1 ? 'curious' : 'neutral'),
    visual: '',
    claims: [{ text: c.s, kind: 'verified', source: sources[0].title }],
  }));
  return ScriptDraft.parse({
    title,
    bigIdea: '',
    hooks: [hook, `What is really going on with ${title}?`, `Here is the strange part about ${title}.`].map((t) => ({
      style: 'draft',
      text: t,
    })),
    musicMood: 'curious',
    scenes: [
      { purpose: 'hook', lines: line(`What is really going on with ${title}?`, 'dramatic') },
      ...body,
      { purpose: 'ending', lines: line('And now you know.', 'warm') },
    ],
  });
}
