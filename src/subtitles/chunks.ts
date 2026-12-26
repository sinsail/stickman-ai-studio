import type { Settings, Word } from '../core/schema';
export interface Chunk {
  s: number;
  e: number;
  words: Word[];
}
/** Group words into caption cards: tight punchy groups for Shorts, readable phrases for long-form. */
export function chunkWords(words: Word[], format: Settings['format'], scale = 1): Chunk[] {
  const maxChars = Math.round((format === 'short' ? 19 : 42) / Math.max(0.8, scale)),
    maxWords = format === 'short' ? 4 : 9;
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
        /[.!?]["')]*$/.test(prev.w) ||
        (format === 'long' && /[,;:—]$/.test(prev.w) && len > maxChars * 0.5))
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
      !/[.!?]["')]*$/.test(q.words.at(-1)!.w)
    ) {
      q.words = [...q.words, ...c.words];
      q.e = c.e;
      out.splice(i, 1);
    }
  }
  // Cards stay up until the next one so captions never flicker.
  for (let i = 0; i < out.length; i++)
    out[i].e = i + 1 < out.length ? (out[i + 1].s - out[i].e < 0.6 ? out[i + 1].s : out[i].e + 0.35) : out[i].e + 0.35;
  return out;
}
