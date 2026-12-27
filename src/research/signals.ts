/** Two public signals of what people want right now. Neither needs a key, and the studio works without them. */
import { DOMParser } from 'linkedom';
import type { Country } from '../storytelling/audience';

export interface Trend {
  search: string;
  traffic: string;
  at: string;
  news: { title: string; url: string }[];
}
const get = async (url: string) => {
  const r = await fetch(url, { signal: AbortSignal.timeout(12_000) });
  if (!r.ok) throw new Error(`${new URL(url).host} answered ${r.status}`);
  return r.text();
};
export function readTrends(xml: string): Trend[] {
  const doc = new DOMParser().parseFromString(xml, 'text/xml');
  const text = (el: Element, tag: string) => el.getElementsByTagName(tag)[0]?.textContent?.trim() ?? '';
  return [...(doc.getElementsByTagName('item') as unknown as Iterable<Element>)]
    .map((i) => ({
      search: text(i, 'title'),
      traffic: text(i, 'ht:approx_traffic'),
      at: text(i, 'pubDate'),
      news: [...(i.getElementsByTagName('ht:news_item') as unknown as Iterable<Element>)]
        .map((n) => ({ title: text(n, 'ht:news_item_title'), url: text(n, 'ht:news_item_url') }))
        .filter((n) => /^https?:/.test(n.url)),
    }))
    .filter((t) => t.search);
}
/** What a country is searching for on Google today. */
export const googleTrends = async (country: Country) =>
  readTrends(await get(`https://trends.google.com/trending/rss?geo=${country}`));

/** What people type into YouTube's search box, starting from these words. */
export async function youtubeSearches(...starts: string[]): Promise<string[]> {
  const found = await Promise.allSettled(
    starts
      .map((q) => q.trim().slice(0, 80))
      .filter(Boolean)
      .map(async (q) => {
        const reply = JSON.parse(
          await get(
            `https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&hl=en&q=${encodeURIComponent(q)}`,
          ),
        );
        return Array.isArray(reply?.[1]) ? reply[1].filter((x: unknown): x is string => typeof x === 'string') : [];
      }),
  );
  return [...new Set(found.flatMap((f) => (f.status === 'fulfilled' ? f.value : [])))].slice(0, 40);
}
/** False only when a page is certainly gone. Sites that refuse robots get the benefit of the doubt. */
export async function linkWorks(url: string) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(8_000), headers: { 'user-agent': 'Mozilla/5.0' } });
    void r.body?.cancel();
    return r.status !== 404 && r.status !== 410;
  } catch (e) {
    // An address that does not exist is gone. A slow or broken connection says nothing about the page.
    const code = (e as { cause?: { code?: string } }).cause?.code;
    return URL.canParse(url) && code !== 'ENOTFOUND';
  }
}
