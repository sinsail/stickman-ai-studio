/** What the owner's YouTube numbers say. Videos are compared only with others of similar length on the same channel. */
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { config } from '../core/config';
import { listProjects, writeJson } from '../core/store';
import { APPROACHES, type Approach } from './formats';

const share = z.number().min(0).max(100).nullable().default(null);
export const Numbers = z.object({
  /** Click-through rate, still watching at 30 seconds, average percentage viewed. */
  ctr: share,
  at30: share,
  // A Short that loops can pass 100%.
  viewed: z.number().min(0).max(500).nullable().default(null),
  lesson: z.string().trim().max(300).default(''),
});
export type Numbers = z.infer<typeof Numbers>;
export interface ResultRow extends Numbers {
  id: string;
  title: string;
  approach?: Approach;
  seconds: number;
  format: 'short' | 'long';
  host: string;
  reading: string;
}
const file = () => path.join(config.style, 'results.json');
function stored(): Record<string, Numbers> {
  try {
    return z.record(z.string(), Numbers).parse(JSON.parse(fs.readFileSync(file(), 'utf8')));
  } catch {
    return {};
  }
}
export function saveNumbers(id: string, raw: unknown) {
  const all = stored();
  all[id] = Numbers.parse({ ...all[id], ...(raw as object) });
  fs.mkdirSync(config.style, { recursive: true });
  writeJson(file(), all);
}
const median = (v: number[]) => {
  const s = [...v].sort((a, b) => a - b),
    m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const PEERS = 3;
type Measured = Pick<ResultRow, 'id' | 'format' | 'seconds' | 'ctr' | 'at30' | 'viewed'>;
export function reading(row: Measured, all: Measured[]): string {
  if (row.ctr === null && row.at30 === null && row.viewed === null) return '';
  const peers = all.filter(
      (x) =>
        x.id !== row.id && x.format === row.format && x.seconds / row.seconds < 1.5 && row.seconds / x.seconds < 1.5,
    ),
    against = (k: 'ctr' | 'at30' | 'viewed') => {
      const v = peers.map((x) => x[k]).filter((n): n is number => n !== null);
      return row[k] === null || v.length < PEERS ? null : row[k] / (median(v) || 1);
    };
  const ctr = against('ctr'),
    at30 = against('at30'),
    viewed = against('viewed');
  if (ctr === null && at30 === null && viewed === null)
    return `Too early to judge. It takes ${PEERS} other videos of similar length.`;
  const out = [
    ctr !== null && ctr < 0.8 && 'Fewer clicks than usual. Work on the topic, title or thumbnail.',
    at30 !== null &&
      at30 < 0.85 &&
      `${ctr !== null && ctr >= 1 ? 'Good clicks, but a big early drop' : 'A big early drop'}. The hook is weak or doesn't match the title.`,
    viewed !== null &&
      viewed < 0.85 &&
      (at30 === null || at30 >= 0.85) &&
      'People left in the middle. Find that moment in YouTube\u2019s graph, then cut or rewrite it.',
  ].filter(Boolean);
  if (out.length) return out.join(' ');
  return [ctr, at30, viewed].some((x) => x !== null && x > 1.2)
    ? 'Better than your usual. Note what was different.'
    : 'In line with your other videos.';
}
export function resultRows(): ResultRow[] {
  const all = stored(),
    rows = listProjects().map((p) => ({
      ...Numbers.parse(all[p.id] ?? {}),
      id: p.id,
      title: p.script.title,
      approach: p.input.approach,
      seconds: p.input.duration,
      format: p.settings.format,
      host: p.host,
    }));
  return rows.map((r) => ({ ...r, reading: reading(r, rows) }));
}
/** Six videos of one length with one character: two myth-busters, two "why you do this", two experiment stories. */
export const FIRST_TEST: Approach[] = ['myth', 'why', 'mystery'];
export function firstTest(rows = resultRows()) {
  const groups = new Map<string, ResultRow[]>();
  for (const r of rows) {
    const k = `${r.format} ${r.seconds} ${r.host}`;
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  const count = (g: ResultRow[], a: Approach) => Math.min(2, g.filter((r) => r.approach === a).length),
    sum = (g: ResultRow[]) => FIRST_TEST.reduce((n, a) => n + count(g, a), 0),
    best = [...groups.values()].sort((a, b) => sum(b) - sum(a))[0] ?? [];
  return { made: sum(best), parts: FIRST_TEST.map((a) => ({ approach: a, made: count(best, a), of: 2 })) };
}
/** For the pitch: the channel's own numbers, with a warning when there are too few to mean anything. */
export function resultsNote(rows = resultRows()) {
  const known = rows.filter((r) => r.approach && (r.ctr !== null || r.at30 !== null || r.viewed !== null));
  if (!known.length) return 'The channel has no results yet, so the order of formats is only a starting opinion.';
  const n = (v: number | null) => (v === null ? '?' : `${v}%`);
  return `THE CHANNEL'S OWN RESULTS (never call a format a winner from one or two videos)\n${known
    .slice(0, 20)
    .map(
      (r) =>
        `- ${APPROACHES[r.approach!]}, ${r.format}, ${r.seconds} s: "${r.title}" clicks ${n(r.ctr)}, at 30 s ${n(r.at30)}, viewed ${n(r.viewed)}${r.lesson ? `. Owner's lesson: ${r.lesson}` : ''}`,
    )
    .join('\n')}`;
}
/** So that a new video is not a copy of an earlier one, and can lead into a real one. */
export function pastVideos(except?: string) {
  const list = listProjects()
    .filter((p) => p.id !== except)
    .slice(0, 12);
  return list.length
    ? `EARLIER VIDEOS ON THIS CHANNEL (do not reuse their angle, examples, story or title pattern)\n${list
        .map(
          (p) =>
            `- "${p.script.title}": ${p.script.bigIdea} Opened with: ${p.script.hooks[p.script.chosenHook]?.text ?? ''}`,
        )
        .join('\n')}`
    : 'There are no earlier videos on this channel.';
}
