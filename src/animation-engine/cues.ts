/**
 * Cues anchor animation to speech. A cue is "start", "end", "50%", "2.5s", or a phrase from the narration,
 * optionally followed by an offset: "delivery truck +0.3".
 */
import { isNepali, SENTENCE_END } from '../core/language';
import type { Word } from '../core/schema';

export const normWord = (w: string) =>
  w
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9$%\p{Script=Devanagari}]+/gu, '');
/** How long a word takes to say. In Nepali script every letter without a joining mark is about one syllable. */
export const syllables = (w: string) =>
  isNepali(w)
    ? (w.match(/[\u0904-\u0939](?!\u094d)/g) ?? []).length * 0.8
    : (w.toLowerCase().match(/[aeiouy]+|\d/g) ?? []).length;
export const tokenize = (s: string) =>
  s
    .replace(/[—–]/g, ' ')
    .split(/\s+/)
    .filter((w) => normWord(w));

export function resolveCue(cue: string, words: Word[], duration: number): number | null {
  let raw = cue.trim(),
    offset = 0;
  const m = raw.match(/^(.*?)\s*([+-])\s*(\d+(?:\.\d+)?)s?$/);
  if (m && m[1]) {
    raw = m[1].trim();
    offset = Number(m[3]) * (m[2] === '-' ? -1 : 1);
  }
  const fin = (t: number) => Math.min(Math.max(0, t + offset), duration);
  const low = raw.toLowerCase();
  if (low === 'start') return fin(0);
  if (low === 'end') return fin(words.at(-1)?.e ?? duration);
  if (/^\d+(\.\d+)?%$/.test(low)) return fin((Number(low.slice(0, -1)) / 100) * duration);
  if (/^\d+(\.\d+)?s?$/.test(low) && !words.some((w) => normWord(w.w) === normWord(low))) return fin(parseFloat(low));
  const hay = words.map((w) => normWord(w.w));
  const phrase = tokenize(raw).map(normWord);
  for (let n = phrase.length; n >= Math.max(1, Math.ceil(phrase.length / 2)); n--) {
    for (let from = 0; from + n <= phrase.length; from++) {
      const part = phrase.slice(from, from + n);
      if (n === 1 && phrase.length > 1 && part[0].length < 4) continue;
      for (let i = 0; i + n <= hay.length; i++) if (part.every((p, k) => hay[i + k] === p)) return fin(words[i].s);
    }
  }
  return null;
}

/** Speech-rate estimate used before a real voice take exists. */
export function estimateWords(
  lines: { text: string; pause?: number }[],
  wpm = 165,
): { words: Word[]; duration: number } {
  const words: Word[] = [];
  const perSyl = 60 / wpm / 1.5;
  let t = 0.05;
  lines.forEach((l, line) => {
    for (const w of tokenize(l.text)) {
      const syl = Math.max(1, syllables(w));
      const d = perSyl * (0.35 + syl * 0.8);
      words.push({ w, s: t, e: t + d, line });
      t += d + (SENTENCE_END.test(w) ? 0.3 : /[,;:]$/.test(w) ? 0.14 : 0.015);
    }
    t += l.pause ?? 0;
  });
  return { words, duration: t };
}
