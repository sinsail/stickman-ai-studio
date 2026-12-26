/** Ready-to-paste details for the upload page. The studio itself never uploads anything. */
import type { Project } from '../core/schema';
import { resolveVideo } from '../animation-engine/resolve';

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
export function youtubeDetails(p: Project) {
  const chapters = chapterList(p),
    links = (p.research?.sources ?? []).filter((s) => /^https?:/.test(s.url));
  const description = [
    p.script.description,
    chapters.length && `Chapters\n${chapters.join('\n')}`,
    links.length && `Sources\n${links.map((s) => `${s.title || new URL(s.url).host}: ${s.url}`).join('\n')}`,
  ]
    .filter(Boolean)
    .join('\n\n')
    .slice(0, 5000);
  return { title: p.script.title.slice(0, 100), altTitles: p.script.altTitles, description, tags: p.script.tags };
}
