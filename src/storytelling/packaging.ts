/** Title, description, tags and hashtags, written after the script and based on what people type into YouTube. */
import { z } from 'zod';
import { ShortIdea, type ProjectInput, type ScriptDraft, type Settings } from '../core/schema';
import type { Report } from '../core/progress';
import { youtubeSearches } from '../research/signals';
import { askJson } from '../scriptwriter/llm';
import { audienceNote } from './audience';
import { creatorGuide } from './guide';
import { pastVideos } from './results';

export const Packaging = z.object({
  titles: z.array(z.string().min(1)).min(3),
  description: z.string().min(1),
  tags: z.array(z.string()).min(1),
  hashtags: z.array(z.string()).default([]),
  shorts: z.array(ShortIdea).default([]),
});
export type Packaging = z.infer<typeof Packaging>;

/** YouTube counts 500 characters over all tags; a tag with a space also costs its quotes. */
export function fitTags(tags: string[]) {
  const out: string[] = [];
  let used = 0;
  for (const raw of tags) {
    const t = raw
        .replace(/[<>,"#]/g, '')
        .replace(/\s+/g, ' ')
        .trim(),
      cost = t.length + (t.includes(' ') ? 2 : 0) + (out.length ? 1 : 0);
    if (!t || out.some((x) => x.toLowerCase() === t.toLowerCase()) || used + cost > 480) continue;
    used += cost;
    out.push(t);
  }
  return out;
}
export const fitHashtags = (tags: string[]) =>
  [...new Set(tags.map((t) => t.replace(/[^\p{L}\p{M}\p{N}_]/gu, '')).filter(Boolean))].slice(0, 3).map((t) => `#${t}`);

/** How many of these titles open with the same two words. */
export function sameStart(titles: string[]) {
  const n = new Map<string, number>();
  for (const t of titles) {
    const k = t.toLowerCase().split(/\s+/).slice(0, 2).join(' ');
    n.set(k, (n.get(k) ?? 0) + 1);
  }
  return Math.max(0, ...n.values());
}
/** Spoken at the narrator's pace, this many words stay under 45 seconds. */
const SHORT_WORDS = 100;
export function packagingProblems(v: Packaging, shorts = 0): string[] {
  const out: string[] = [],
    first = v.description.split('\n')[0];
  v.titles.forEach((t, i) => {
    if (t.length > 70) out.push(`Title ${i + 1} has ${t.length} characters. Phones cut it off: 60 at most.`);
    if (/[<>]/.test(t)) out.push(`Title ${i + 1} contains < or >, which YouTube refuses.`);
    const shouted = t.match(/\b[A-Z]{4,}\b/g) ?? [];
    if (shouted.length > 1) out.push(`Title ${i + 1} shouts. At most one word in capitals.`);
  });
  if (new Set(v.titles.map((t) => t.toLowerCase())).size < v.titles.length) out.push('Two titles are the same.');
  if (first.length > 160)
    out.push(`The first line of the description has ${first.length} characters. Only about 150 show in search.`);
  if (/https?:|#\w/.test(v.description)) out.push('No links or hashtags in "description". They are added separately.');
  if (v.shorts.length < shorts) out.push(`Give ${shorts} Shorts.`);
  v.shorts.forEach((s, i) => {
    const n = s.script.split(/\s+/).length;
    if (n > SHORT_WORDS) out.push(`Short ${i + 1} has ${n} words. Under 45 seconds means ${SHORT_WORDS} at most.`);
  });
  return out;
}
export async function writePackaging(
  script: Pick<ScriptDraft, 'title' | 'bigIdea' | 'hooks' | 'chosenHook'>,
  narration: string,
  input: ProjectInput,
  settings: Pick<Settings, 'format'>,
  report: Report,
  /** Set when this is an existing video, so it is not compared with itself. */
  id?: string,
): Promise<Packaging> {
  const long = settings.format === 'long',
    keep = id ? '' : input.title;
  report({ stage: 'titles', message: 'Checking what people search for on YouTube' });
  const topic = input.topic.split('\n')[0],
    searches = await youtubeSearches(topic, topic.split(/\s+/).slice(0, 5).join(' '), script.title);
  report({ stage: 'titles', message: 'Writing titles, description and tags' });
  const r = await askJson(
    Packaging,
    {
      system: `You write the titles, descriptions and tags of a YouTube channel. You want the right viewer to click and then feel the video kept its word.

- Title: one clear idea, 40 to 60 characters, the most important words first, in words this age group uses. Curiosity comes from a specific true detail, never from hiding what the video is about. Nothing the video does not deliver.
- Each title takes a different route: the question people search for, the surprising claim, the consequence for the viewer, the story, the mistake everyone makes.
- Description: the first line repeats the promise with the main search words, at most 150 characters. Then two or three short sentences on what the viewer finds out. Plain sentences, not a list of keywords. No "in this video", no links, no hashtags, no request to subscribe. The studio adds the sources and the line saying the video is AI-made, so leave both out.
- Tags matter little on YouTube. Use them for the exact topic, real searches and common misspellings: 8 to 15, most specific first. No tags about other channels or unrelated trends.
- Hashtags: 3, specific first.
- Search phrases you are given are what people typed. Use one only when the video answers it.

${creatorGuide()}`,
      effort: 'medium',
      prompt: `${audienceNote(input)}\nFormat: ${settings.format === 'short' ? 'YouTube Short, also posted on TikTok and Instagram' : 'YouTube video'}\nTopic: ${input.topic}\nWorking title: ${script.title}\nBig idea: ${script.bigIdea}\nHook: ${script.hooks[script.chosenHook]?.text ?? ''}\n\nNARRATION\n${narration}\n\n${pastVideos(id)}\n\nWHAT PEOPLE TYPE INTO YOUTUBE\n${searches.map((s) => `- ${s}`).join('\n') || '(not available)'}\n\n${keep ? `The owner already chose the title "${keep}". Give it first, unchanged, then two backups.` : 'Give 3 titles: your final pick, then two backups.'}${long ? ' Also cut two Shorts out of this video. Each takes one moment that works alone, has its own hook as its first line, and ends on an answer. At most 90 spoken words each, and no fact that is not in the narration.' : ''}\nJSON shape: {"titles": [""], "description": "", "tags": [""], "hashtags": [""]${long ? ', "shorts": [{"title": "", "hook": "the first line", "script": "every spoken word, starting with the hook"}, 2 in total]' : ''}}`,
    },
    (v) => packagingProblems(v, long ? 2 : 0),
  );
  // The owner's choice stands, whatever came back.
  const titles = keep ? [keep, ...r.titles.filter((t) => t.toLowerCase() !== keep.toLowerCase())] : r.titles;
  return {
    ...r,
    titles: titles.slice(0, 3).map((t) => t.slice(0, 100)),
    shorts: r.shorts.slice(0, 2),
    tags: fitTags(r.tags),
    hashtags: fitHashtags(r.hashtags),
  };
}
