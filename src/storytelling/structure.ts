/** Pacing maths and the retention rules every script is checked against. */
import { type Language, sentences } from '../core/language';
import type { ProjectInput, ScriptDraft, ScriptScene, Settings } from '../core/schema';
import { audienceNote } from './audience';
import { APPROACHES } from './formats';

export interface Plan {
  words: number;
  scenes: [number, number];
  chapters: number;
  wordsPerScene: [number, number];
  reHookEvery: string;
}
export function planFor(seconds: number, format: Settings['format'], language: Language = 'en'): Plan {
  // Measured on finished videos with the bundled narrator: scene pauses and jokes bring speech down to about 2.35 words per second.
  // Nepali puts more into one word. A finished Short came to 1.65 words per second.
  const nepali = language === 'ne',
    words = Math.round(seconds * (nepali ? 1.65 : 2.35)),
    per: [number, number] = format === 'short' ? (nepali ? [7, 16] : [10, 22]) : nepali ? [11, 24] : [16, 34];
  const mid = (per[0] + per[1]) / 2,
    n = words / mid;
  return {
    words,
    scenes: [Math.max(4, Math.floor(n * 0.85)), Math.max(5, Math.ceil(n * 1.2))],
    wordsPerScene: per,
    chapters: seconds >= 300 ? Math.round(seconds / 130) : 1,
    reHookEvery: seconds <= 60 ? '10 seconds' : '30-40 seconds',
  };
}
export const countWords = (s: Pick<ScriptDraft, 'scenes'>) =>
  s.scenes.reduce((n, q) => n + q.lines.reduce((m, l) => m + l.text.split(/\s+/).filter(Boolean).length, 0), 0);

const BANNED: [RegExp, string][] = [
  [/^(hi|hey|hello|welcome|what'?s up|greetings)\b/i, 'opens with a greeting'],
  [/welcome (back )?to (my|the|our) channel/i, 'says "welcome to the channel"'],
  [/^(in this video|today,? (we|i)|let'?s (talk|dive))/i, 'opens by announcing the video instead of hooking'],
];
const FILLER =
  /\b(delve|dive deep|game.?changer|in today'?s (world|digital)|ever-evolving|unlock the (power|secrets)|buckle up|without further ado|tapestry)\b/i;
/** Phrases that make viewers write "get to the point" in the comments. */
const STALLING =
  /\b(before we (get|dive|jump|start|begin)|but first,? (let|we)|we'?ll get to that|more on that (later|in a)|stay tuned|keep watching|wait (for it|until the end)|as (i|we) (said|mentioned)|like (i|we) said|in other words|to (recap|summari[sz]e|sum up)|in conclusion|needless to say|it'?s (important|worth) (to note|noting)|let me explain|without wasting)\b/i;
const SMALL = new Set(
  'the a an and or but so of to in on at for with from by as it its is are was were be been this that these those you your they their we our he she his her not no just all can will would than then there here what when who how why if into about up out over'.split(
    ' ',
  ),
);
const keywords = (s: string) =>
  new Set((s.toLowerCase().match(/[\p{L}\p{M}\p{N}']+/gu) ?? []).filter((w) => w.length > 2 && !SMALL.has(w)));
/** Padding: lines that stall, and lines that say again what was already said. */
export function rambling(scenes: Pick<ScriptScene, 'lines'>[], before: Pick<ScriptScene, 'lines'>[] = []): string[] {
  const out: string[] = [],
    spoken = (list: typeof scenes) =>
      list.flatMap((s) => s.lines.flatMap((l) => sentences(l.text))).filter((t) => t.trim());
  const seen = spoken(before).map((t) => ({ t, k: keywords(t) }));
  for (const t of spoken(scenes)) {
    const stall = t.match(STALLING);
    if (stall) out.push(`"${stall[0]}" stalls. Cut it and say the thing itself.`);
    const k = keywords(t);
    if (k.size >= 5) {
      const twin = seen.find((x) => {
        const both = [...k].filter((w) => x.k.has(w)).length;
        return both / Math.min(k.size, x.k.size) >= 0.8 && x.k.size >= 5;
      });
      if (twin) out.push(`"${t}" repeats "${twin.t}". Say it once, or say something new.`);
    }
    seen.push({ t, k });
  }
  return out;
}
/** Share of the words spoken before the first scene that explains something or pays off. */
export function wordsBeforeAnswer(s: Pick<ScriptDraft, 'scenes'>) {
  const i = s.scenes.findIndex((q) => q.purpose === 'explanation' || q.purpose === 'payoff');
  return i < 0 ? 1 : countWords({ scenes: s.scenes.slice(0, i) }) / Math.max(1, countWords(s));
}
const EXPERT =
  /(?:\bi am|\bi'?m|\b(?:speaking|talking) as|(?:^|[.!?,]\s+)as) (a|an|your) ((licensed|trained|clinical|certified|real) )?(doctor|physician|therapist|psychologist|psychiatrist|scientist|neuroscientist|nutritionist|lawyer|expert)\b/i;
export const claimsToBeExpert = (scenes: Pick<ScriptScene, 'lines'>[]) =>
  scenes
    .flatMap((s) => s.lines.map((l) => l.text.match(EXPERT)?.[0]))
    .filter(Boolean)
    .map((x) => `"${x}": nobody in the video may claim to be an expert.`);
/** Where a purpose first appears, as a number of words spoken before it. */
const wordsBefore = (s: Pick<ScriptDraft, 'scenes'>, i: number) => countWords({ scenes: s.scenes.slice(0, i) });
const firstSentence = (t: string) => sentences(t.trim())[0];
const plain = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{M}\p{N} ]/gu, '');
/** The line that opens the video is spoken and shown as the first, large subtitle. Every script and every edit has to pass this. */
export function openingProblems(scenes: Pick<ScriptScene, 'lines'>[]): string[] {
  const line = scenes[0]?.lines[0],
    out: string[] = [];
  if (!line) return out;
  for (const [re, why] of BANNED)
    if (re.test(line.text)) out.push(`The first line ${why}. Start in the middle of something surprising.`);
  const n = firstSentence(line.text).split(/\s+/).length;
  if (n > 14)
    out.push(
      `The first sentence has ${n} words. It is the first subtitle and must be read at a glance: one complete sentence of 12 words at most.`,
    );
  const punch = plain(line.punch ?? '').trim();
  if (!punch || punch.split(/\s+/).length > 3 || !` ${plain(line.text)} `.includes(` ${punch} `))
    out.push(
      'The first line needs "punch": the 1 to 3 words in a row that carry the surprise, copied exactly from it.',
    );
  return out;
}
export function lintScript(s: ScriptDraft, plan: Plan, most = 8): string[] {
  const out: string[] = openingProblems(s.scenes);
  if (s.scenes[0]?.purpose !== 'hook') out.push('Scene 1 must have purpose "hook".');
  if (!s.scenes.some((q) => q.purpose === 'payoff')) out.push('No scene has purpose "payoff".');
  if (s.scenes.at(-1)?.purpose !== 'ending') out.push('The last scene must have purpose "ending".');
  if (s.scenes.length > 5 && !s.scenes.some((q) => q.purpose === 'interrupt'))
    out.push('Add at least one "interrupt" scene: a funny or unexpected break in the pattern.');
  const wait = wordsBeforeAnswer(s);
  if (wait > 0.5)
    out.push(
      `The first real answer comes after ${Math.round(wait * 100)}% of the video. Give a partial answer (purpose "explanation") within the first third.`,
    );
  const total = countWords(s),
    payoff = s.scenes.findIndex((q) => q.purpose === 'payoff');
  // 70 words take about 30 seconds.
  if (payoff > 0 && wordsBefore(s, payoff) < Math.min(70, total / 3))
    out.push('The main answer is given away in the opening. Move the "payoff" towards the end.');
  if (
    plan.words > 400 &&
    !s.scenes.some((q, i) => q.purpose === 'curiosity' && Math.abs(wordsBefore(s, i) / total - 0.5) < 0.18)
  )
    out.push(
      'Around the middle, add a scene of purpose "curiosity" with a new question ("but that doesn\'t explain...").',
    );
  out.push(...claimsToBeExpert(s.scenes));
  out.push(...rambling(s.scenes));
  const n = countWords(s);
  if (n < plan.words * (plan.words > 400 ? 0.7 : 0.85) || n > plan.words * 1.15)
    out.push(
      `The narration is ${n} words. It must be ${Math.round(plan.words * 0.93)}-${Math.round(plan.words * 1.07)} to fit the running time.`,
    );
  s.scenes.forEach((q, i) => {
    const w = q.lines.reduce((m, l) => m + l.text.split(/\s+/).length, 0);
    if (w > plan.wordsPerScene[1] * 1.7)
      out.push(`Scene ${i + 1} has ${w} words. Split it: the picture has to change more often.`);
  });
  const all = s.scenes.flatMap((q) => q.lines.map((l) => l.text)).join(' '),
    f = all.match(FILLER);
  if (f) out.push(`Remove the cliche "${f[0]}".`);
  if ((all.match(/\bsubscrib/gi) ?? []).length > 1) out.push('Ask for a subscribe at most once.');
  return out.slice(0, most);
}
export const TONE = (i: ProjectInput) =>
  `Topic: ${i.topic}\n${i.approach ? `Format: ${APPROACHES[i.approach]}\n` : ''}${i.angle ? `Angle chosen by the owner, which the video must follow: ${i.angle}\n` : ''}${i.question ? `The one question the video answers: ${i.question}\n` : ''}${i.title ? `Title chosen by the owner. The video must fully deliver it: ${i.title}\n` : ''}${i.take ? `The creator's own take (build the video around it, keep their point, and invent nothing about them: no age, job, place, family or event they did not mention): ${i.take}\n` : ''}${audienceNote(i)}\nTone: ${i.tone}\nComplexity: ${{ simple: 'simple: one big idea, zero jargon', medium: 'medium: name the key terms and explain each', deep: 'deep: go into how it works, still in plain words' }[i.complexity]}`;
