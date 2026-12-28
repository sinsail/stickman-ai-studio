import { SENTENCE_END } from '../core/language';
import { normWord } from '../animation-engine/cues';
import type { ResolvedScene } from '../animation-engine/resolve';
import type { Settings, Word } from '../core/schema';
export interface Chunk {
  s: number;
  e: number;
  words: Word[];
  /** Part of the line that opens the video, which is shown large. */
  opening?: boolean;
  /** Words to highlight, by position in this card. */
  punch?: number[];
}
/** Group words into caption cards: tight punchy groups for Shorts, readable phrases for long-form. */
export function chunkWords(words: Word[], format: Settings['format'], scale = 1, opening = false): Chunk[] {
  // The opening line stays whole, so it reads as one sentence with the sound off.
  const maxChars = Math.round((format === 'short' ? (opening ? 30 : 19) : opening ? 76 : 42) / Math.max(0.8, scale)),
    maxWords = format === 'short' ? (opening ? 7 : 4) : opening ? 16 : 9;
  const out: Chunk[] = [];
  let cur: Word[] = [];
  const flush = () => {
    if (cur.length) out.push({ s: cur[0].s, e: cur.at(-1)!.e, words: cur });
    cur = [];
  };
  for (const w of words) {
    const len = cur.reduce((n, q) => n + q.w.length + 1, 0) + w.w.length,
      prev = cur.at(-1);
    if (
      prev &&
      (len > maxChars ||
        cur.length >= maxWords ||
        w.line !== prev.line ||
        w.s - prev.e > 0.55 ||
        SENTENCE_END.test(prev.w) ||
        (format === 'long' && !opening && /[,;:—]$/.test(prev.w) && len > maxChars * 0.5))
    )
      flush();
    cur.push(w);
  }
  flush();
  // A lone quick word joins the card before it instead of flashing by.
  for (let i = out.length - 1; i > 0; i--) {
    const c = out[i],
      q = out[i - 1];
    if (
      c.words.length === 1 &&
      c.e - c.s < 0.4 &&
      c.words[0].line === q.words[0].line &&
      c.s - q.e < 0.3 &&
      !SENTENCE_END.test(q.words.at(-1)!.w)
    ) {
      q.words = [...q.words, ...c.words];
      q.e = c.e;
      out.splice(i, 1);
    }
  }
  return hold(out);
}
/** Cards stay up until the next one so captions never flicker. */
function hold(out: Chunk[]) {
  for (let i = 0; i < out.length; i++)
    out[i].e = i + 1 < out.length ? (out[i + 1].s - out[i].e < 0.6 ? out[i + 1].s : out[i].e + 0.35) : out[i].e + 0.35;
  return out;
}
/** Sentences of the first line that start within this many seconds count as the opening. */
const OPENING = 5;
/** The subtitle cards of one scene, as drawn: the line that opens the video is large, the rest is normal. */
export function subtitleCards(R: Pick<ResolvedScene, 'index' | 'words' | 'settings' | 'scene'>): Chunk[] {
  const { format, subtitles } = R.settings;
  let n = 0;
  if (R.index === 0)
    for (let i = 0; i < R.words.length && R.words[i].line === 0; i++)
      if (R.words[i].s < OPENING || n > i) {
        n = i + 1;
        while (n < R.words.length && R.words[n].line === 0 && !SENTENCE_END.test(R.words[n - 1].w)) n++;
        i = n - 1;
      }
  if (!n) return chunkWords(R.words, format, subtitles.scale);
  const first = R.words.slice(0, n),
    want = (R.scene.lines[0].punch ?? '').split(/\s+/).map(normWord).filter(Boolean),
    at = want.length
      ? first.findIndex((_, i) => want.every((w, k) => first[i + k] && normWord(first[i + k].w) === w))
      : -1;
  let k = 0;
  const cards = chunkWords(first, format, subtitles.scale, true).map((c) => {
    const from = k;
    k += c.words.length;
    return {
      ...c,
      opening: true,
      punch: at < 0 ? [] : c.words.flatMap((_, i) => (from + i >= at && from + i < at + want.length ? [i] : [])),
    };
  });
  for (const c of cards) c.e = c.words.at(-1)!.e;
  const rest = chunkWords(R.words.slice(n), format, subtitles.scale);
  for (const c of rest) c.e = c.words.at(-1)!.e;
  return hold([...cards, ...rest]);
}
