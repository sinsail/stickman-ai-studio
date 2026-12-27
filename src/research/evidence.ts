/** The pages behind the facts, opened again so that a claim can be compared with what they really say. */
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../core/config';
import type { ProjectInput, Research } from '../core/schema';
import { hash, writeJson } from '../core/store';
import { readFile, readUrl } from '.';

export interface Page {
  id: string;
  title: string;
  link: string;
  /** Empty when the page could not be opened. */
  text: string;
  /** Numbers of the research facts that came from it. */
  facts: number[];
}
const KEEP = 14 * 24 * 3600_000;
/** A web page as text. Kept for two weeks, because a script is often checked more than once. */
export async function openPage(url: string): Promise<{ title: string; text: string } | null> {
  if (!/^https?:/.test(url)) return null;
  const file = path.join(config.projects, '.pages', `${hash(['2', url])}.json`),
    age = Date.now() - (fs.statSync(file, { throwIfNoEntry: false })?.mtimeMs ?? 0);
  if (age < KEEP) return JSON.parse(fs.readFileSync(file, 'utf8'));
  const page = await readUrl(url).catch(() => null);
  // Shorter than this is an error message, a robot check or a list of authors, not the page.
  if (!page || page.text.length < 400) return null;
  const { title, text } = page;
  writeJson(file, { title, text });
  return { title, text };
}
export async function openPages(r: Research, input: Pick<ProjectInput, 'sourceFiles'>): Promise<Page[]> {
  const from = new Map<string, number[]>();
  r.facts.forEach((f, i) => {
    if (!f.source) return;
    // A fact may name its source by title instead of by address.
    const link = r.sources.find((s) => s.title === f.source && s.url)?.url ?? f.source;
    from.set(link, [...(from.get(link) ?? []), i + 1]);
  });
  const files = await Promise.all(input.sourceFiles.map((f) => readFile(f).catch(() => null)));
  return Promise.all(
    [...from].map(async ([source, facts], i) => {
      const file = files.find((f) => f && (f.title === source || files.length === 1));
      const page = /^https?:/.test(source) ? await openPage(source) : file;
      return {
        id: `P${i + 1}`,
        title: page?.title || r.sources.find((s) => s.url === source)?.title || source,
        link: source,
        text: page?.text ?? '',
        facts,
      };
    }),
  );
}

/** Letters and digits only, so line breaks, hyphens and curly quotes make no difference. */
const squash = (s: string) =>
  s
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');
/** Is this passage really on the page? A quote may leave words out with "...", but every part must be there. */
export function onPage(text: string, quote: string): boolean {
  const parts = quote
    .split(/\.{3}|…|\[[^\]]*\]/)
    .map(squash)
    .filter(Boolean);
  if (parts.join('').length < 20) return false;
  const page = squash(text);
  return parts.every((p) => page.includes(p));
}
const terms = (s: string) => new Set(s.toLowerCase().match(/[\p{L}]{4,}|\d+/gu) ?? []);
/** The parts of a long page that have to do with these sentences, in the order they stand there. */
export function relevant(text: string, about: string[], room: number): string {
  if (text.length <= room) return text;
  const size = 1200,
    want = about.map(terms),
    parts = Array.from({ length: Math.ceil(text.length / size) }, (_, i) => {
      const part = text.slice(i * size, (i + 1) * size),
        has = terms(part);
      return {
        i,
        part,
        score: Math.max(0, ...want.map((w) => [...w].filter((x) => has.has(x)).length / Math.max(4, w.size))),
      };
    });
  const best = [...parts]
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .slice(0, Math.max(1, Math.floor(room / size)))
    .sort((a, b) => a.i - b.i);
  return best.map((b, k) => `${k && best[k - 1].i !== b.i - 1 ? '\n[...]\n' : ''}${b.part}`).join('');
}
