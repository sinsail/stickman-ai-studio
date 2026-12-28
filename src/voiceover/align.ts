/** Match what was heard to what was written, so every script word gets a time even when the recogniser mishears. */
import type { Word } from '../core/schema';
import { normWord, syllables, tokenize } from '../animation-engine/cues';
import type { HeardWord } from './local';

export function similarity(a: string, b: string): number {
  if (a === b) return 1;
  if (!a || !b) return 0;
  const d = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0];
    d[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const q = d[j];
      d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = q;
    }
  }
  return 1 - d[b.length] / Math.max(a.length, b.length);
}
const SOUNDS_ALIKE: [RegExp, string][] = [
  [/ई/g, 'इ'],
  [/ी/g, 'ि'],
  [/ऊ/g, 'उ'],
  [/ू/g, 'ु'],
  [/[ँंणञङ]/g, 'न'],
  [/[षश]/g, 'स'],
  [/व/g, 'ब'],
  [/ौ/g, 'ो'],
  [/ै/g, 'े'],
  [/[़ः]/g, ''],
];
/** Nepali has letters that sound the same, and a recogniser picks either. English words come back unchanged. */
const sound = (w: string) => SOUNDS_ALIKE.reduce((s, [from, to]) => s.replace(from, to), normWord(w));
const weight = (w: string) => 0.6 + syllables(w) + (/[.!?।]$/.test(w) ? 0.9 : /[,;:]$/.test(w) ? 0.4 : 0);

export function alignWords(
  script: { w: string; line: number }[],
  heard: HeardWord[],
  start: number,
  end: number,
): { words: Word[]; confidence: number } {
  const n = script.length,
    m = heard.length,
    a = script.map((x) => sound(x.w)),
    b = heard.map((x) => sound(x.w));
  const W = m + 1,
    S = new Float32Array((n + 1) * W),
    GAP = -0.45;
  for (let i = 1; i <= n; i++) S[i * W] = i * GAP;
  for (let j = 1; j <= m; j++) S[j] = j * GAP;
  const score = (i: number, j: number) => {
    const s = similarity(a[i], b[j]);
    return s > 0.55 ? s * 2 : -0.9;
  };
  for (let i = 1; i <= n; i++)
    for (let j = 1; j <= m; j++)
      S[i * W + j] = Math.max(
        S[(i - 1) * W + j - 1] + score(i - 1, j - 1),
        S[(i - 1) * W + j] + GAP,
        S[i * W + j - 1] + GAP,
      );
  const hit: (HeardWord | null)[] = Array(n).fill(null);
  for (let i = n, j = m; i > 0 && j > 0;) {
    const v = S[i * W + j];
    if (Math.abs(v - (S[(i - 1) * W + j - 1] + score(i - 1, j - 1))) < 1e-4) {
      if (similarity(a[i - 1], b[j - 1]) > 0.55) hit[i - 1] = heard[j - 1];
      i--;
      j--;
    } else if (Math.abs(v - (S[(i - 1) * W + j] + GAP)) < 1e-4) i--;
    else j--;
  }
  const words: Word[] = script.map((x, i) => ({ w: x.w, s: hit[i]?.s ?? -1, e: hit[i]?.e ?? -1, line: x.line }));
  for (let i = 0; i < n;) {
    if (words[i].s >= 0) {
      i++;
      continue;
    }
    let j = i;
    while (j < n && words[j].s < 0) j++;
    // Heard words can overlap slightly. A missed word between them borrows time from the one before, never from the one after.
    const to = j < n ? words[j].s : end,
      from = Math.max(i ? words[i - 1].s : start, Math.min(i ? words[i - 1].e : start, to - 0.06 * (j - i)));
    const total = words.slice(i, j).reduce((s, w) => s + weight(w.w), 0);
    let t = from;
    for (; i < j; i++) {
      const d = ((to - from) * weight(words[i].w)) / total;
      words[i].s = t;
      words[i].e = t + d;
      t += d;
    }
  }
  for (let i = 0; i < n; i++) {
    const next = words[i + 1]?.s ?? end;
    words[i].e = Math.max(
      words[i].s + 0.04,
      Math.min(next, Math.max(words[i].e, Math.min(next, words[i].s + 0.09 * weight(words[i].w) + 0.1))),
    );
  }
  return { words, confidence: n ? hit.filter(Boolean).length / n : 0 };
}
/**
 * The same, letter by letter. A Nepali recogniser often joins two words or splits one, so whole words cannot be compared.
 * For one passage at a time: the work grows with the square of its length.
 */
export function alignLetters(script: { w: string; line: number }[], heard: HeardWord[], start: number, end: number) {
  const letters = script.flatMap((x, line) => [...sound(x.w)].map((w) => ({ w, line }))),
    said = heard.flatMap((h) => {
      const all = [...sound(h.w)],
        one = (h.e - h.s) / Math.max(1, all.length);
      return all.map((w, i) => ({ w, s: h.s + i * one, e: h.s + (i + 1) * one }));
    }),
    found = alignWords(letters, said, start, end),
    words = script.map((x, i): Word => {
      const mine = found.words.filter((l) => l.line === i);
      return { ...x, s: mine[0].s, e: mine.at(-1)!.e };
    });
  return { words, confidence: found.confidence };
}
export const scriptWords = (lines: { text: string }[]) =>
  lines.flatMap((l, line) => tokenize(l.text).map((w) => ({ w, line })));
const NUMBER =
  /^(and|a|zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion|point|percent)+$/;
/** Words of the script that a plain transcript does not contain, allowing for spelling. */
export function missingWords(script: string, transcript: string): string[] {
  const got = tokenize(transcript.replace(/-/g, ' ')).map(sound),
    joined = got.join(''),
    digits = /\d/.test(transcript); // "forty-nine" is written down as "49"
  return tokenize(script)
    .map(sound)
    .filter((w) => !(digits && NUMBER.test(w)) && !joined.includes(w) && !got.some((g) => similarity(g, w) > 0.6));
}
