/** Pacing maths and the retention rules every script is checked against. */
import type { ProjectInput, ScriptDraft, Settings } from '../core/schema';

export interface Plan {
  words: number;
  scenes: [number, number];
  chapters: number;
  wordsPerScene: [number, number];
  reHookEvery: string;
}
export function planFor(seconds: number, format: Settings['format']): Plan {
  // Measured on finished videos with the bundled narrator: scene pauses and jokes bring speech down to about 2.35 words per second.
  const words = Math.round(seconds * 2.35),
    per: [number, number] = format === 'short' ? [10, 22] : [16, 34];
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
export function lintScript(s: ScriptDraft, plan: Plan): string[] {
  const out: string[] = [],
    first = s.scenes[0]?.lines[0]?.text ?? '';
  for (const [re, why] of BANNED)
    if (re.test(first)) out.push(`The first line ${why}. Start in the middle of something surprising.`);
  const opening = first.split(/(?<=[.!?])\s/)[0].split(/\s+/).length;
  if (opening > 18)
    out.push(`The first sentence has ${opening} words. It must land within 5 seconds: 16 words at most.`);
  if (s.scenes[0]?.purpose !== 'hook') out.push('Scene 1 must have purpose "hook".');
  if (!s.scenes.some((q) => q.purpose === 'payoff')) out.push('No scene has purpose "payoff".');
  if (s.scenes.at(-1)?.purpose !== 'ending') out.push('The last scene must have purpose "ending".');
  if (s.scenes.length > 5 && !s.scenes.some((q) => q.purpose === 'interrupt'))
    out.push('Add at least one "interrupt" scene: a funny or unexpected break in the pattern.');
  const n = countWords(s);
  if (n < plan.words * 0.85 || n > plan.words * 1.15)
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
  return out.slice(0, 8);
}
export const TONE = (i: ProjectInput) =>
  `Topic: ${i.topic}\nAudience: ${i.audience}\nTone: ${i.tone}\nComplexity: ${{ simple: 'simple: one big idea, zero jargon', medium: 'medium: name the key terms and explain each', deep: 'deep: go into how it works, still in plain words' }[i.complexity]}`;
