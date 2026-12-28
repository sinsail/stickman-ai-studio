/** The words that go with the video: ready to paste, and used when the studio uploads it. */
import type { Project } from '../core/schema';
import { resolveVideo } from '../animation-engine/resolve';
import { sourceTable } from './check';

const stamp = (seconds: number) => {
  const h = Math.floor(seconds / 3600),
    m = Math.floor((seconds % 3600) / 60),
    s = String(Math.floor(seconds % 60)).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
};
/** YouTube shows chapters only when there are three or more, the first at 0:00, each at least ten seconds long. */
export function chapterList(p: Project): string[] {
  const v = resolveVideo(p),
    marks = p.script.chapters
      .map((c) => ({ title: c.title, i: p.scenes.findIndex((s) => s.id === c.scene) }))
      .filter((c) => c.i >= 0)
      .sort((a, b) => a.i - b.i)
      .map((c) => ({ title: c.title, at: v.starts[c.i] / p.settings.fps }));
  if (marks.length < 3) return [];
  marks[0].at = 0;
  const long = marks.every((m, i) => (marks[i + 1]?.at ?? v.seconds) - m.at >= 10);
  return long ? marks.map((m) => `${stamp(m.at)} ${m.title}`) : [];
}
/** Research notes such as "(Site; only the summary could be read)" are for the maker, not the viewer. */
const cleanTitle = (t: string) => t.replace(/;[^()]*\)/g, ')').trim();
/** YouTube allows 5000 characters and no angle brackets. Lines that do not fit are left out whole. */
function fit(text: string) {
  const clean = text.replace(/[<>]/g, '');
  return clean.length <= 5000 ? clean : clean.slice(0, clean.lastIndexOf('\n', 5000));
}
/** Credit what the video uses. Research that was read but left out is not a source of this video. */
function credits(p: Project) {
  const all = (p.research?.sources ?? []).filter((s) => /^https?:/.test(s.url)),
    used = new Map(
      sourceTable(p)
        .filter((c) => /^https?:/.test(c.link))
        .map((c) => [c.link, { title: all.find((s) => s.url === c.link)?.title || c.study, url: c.link }]),
    );
  return used.size ? [...used.values()] : all;
}
export function youtubeDetails(p: Project) {
  const chapters = chapterList(p),
    links = credits(p);
  const nepali = p.input.language === 'ne';
  const ownVoice = p.scenes.every((s) => p.voices[s.id]?.provider === 'recording');
  const text = [
    p.script.description,
    !/\b(is|are) AI[- ](made|generated)\b/i.test(p.script.description) &&
      (nepali ? `${ownVoice ? 'यो भिडियोको एनिमेसन' : 'यो भिडियोको एनिमेसन र आवाज'} एआईले बनाएको हो। ` : '') +
        (ownVoice ? 'The animation is AI-generated.' : 'Animation and narration are AI-generated.'),
    p.script.hashtags.join(' '),
    chapters.length && `${nepali ? 'अध्यायहरू' : 'Chapters'}\n${chapters.join('\n')}`,
    links.length &&
      `${nepali ? 'स्रोतहरू' : 'Sources'}\n${links.map((s) => `${cleanTitle(s.title) || new URL(s.url).host}: ${s.url}`).join('\n')}`,
  ]
    .filter(Boolean)
    .join('\n\n');
  return {
    title: p.script.title.slice(0, 100),
    altTitles: p.script.altTitles,
    description: fit(text),
    tags: p.script.tags,
    forKids: p.input.age === 'kids',
  };
}
