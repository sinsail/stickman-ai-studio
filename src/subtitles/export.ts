import fs from 'node:fs';
import { resolveVideo } from '../animation-engine/resolve';
import type { Project } from '../core/schema';
import { projectDir } from '../core/store';
import { chunkWords } from './chunks';
const stamp = (t: number, sep: string) => {
  const ms = Math.max(0, Math.round(t * 1000)),
    z = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${z(Math.floor(ms / 36e5))}:${z(Math.floor(ms / 6e4) % 60)}:${z(Math.floor(ms / 1000) % 60)}${sep}${z(ms % 1000, 3)}`;
};
export function captions(p: Project) {
  const v = resolveVideo(p);
  // Files use the longer phrase grouping in both formats: players show them two lines at a time.
  const all = v.scenes.flatMap((R, i) =>
    chunkWords(R.words, 'long').map((c) => ({
      s: c.s + v.starts[i] / R.fps,
      e: Math.min(c.e, R.duration) + v.starts[i] / R.fps,
      text: c.words.map((w) => w.w).join(' '),
    })),
  );
  for (let i = 0; i + 1 < all.length; i++) all[i].e = Math.min(all[i].e, all[i + 1].s);
  return all;
}
export function exportSubtitles(p: Project) {
  const c = captions(p),
    srt = projectDir(p.id, 'subtitles.srt'),
    vtt = projectDir(p.id, 'subtitles.vtt');
  fs.writeFileSync(srt, c.map((q, i) => `${i + 1}\n${stamp(q.s, ',')} --> ${stamp(q.e, ',')}\n${q.text}\n`).join('\n'));
  fs.writeFileSync(
    vtt,
    `WEBVTT\n\n${c.map((q) => `${stamp(q.s, '.')} --> ${stamp(q.e, '.')}\n${q.text}\n`).join('\n')}`,
  );
  return { srt, vtt, count: c.length };
}
