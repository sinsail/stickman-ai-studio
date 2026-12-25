/** Assemble the video: one silent clip per scene (cached by content), joined without re-encoding, plus one mastered soundtrack. */
import { moveFile } from '../core/platform';
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../core/config';
import { missingRules, publishingRules } from '../core/publishing';
import type { Report } from '../core/progress';
import type { Project } from '../core/schema';
import { hash, projectDir, saveProject } from '../core/store';
import { resolveVideo } from '../animation-engine/resolve';
import { ffmpeg } from '../audio/pcm';
import { mixAudio } from '../audio/mix';
import { ensureVoices } from '../voiceover';
import { engineHash, renderClip } from './engine';

export type Quality = 'preview' | 'final';
export const QUALITY = { preview: { scale: 0.5, crf: 24 }, final: { scale: 1, crf: 18 } } as const;
const propsFor = (p: Project, i: number) => ({ scene: p.scenes[i], settings: p.settings, voice: p.voices[p.scenes[i].id], index: i, total: p.scenes.length, prevTransition: p.scenes[i - 1]?.transition });
/** Sound settings do not change the picture, so they are left out of the key. */
export function clipKey(p: Project, i: number, q: Quality, engine = engineHash()) {
  const { audio, voice, ...look } = p.settings; void audio; void voice;
  const v = p.voices[p.scenes[i].id];
  return hash([engine, QUALITY[q], look, p.scenes[i], v && [v.duration, v.words], i === 0, i === p.scenes.length - 1, p.scenes[i - 1]?.transition]);
}
export const clipFile = (p: Project, i: number, q: Quality, engine?: string) => projectDir(p.id, 'clips', `${q}-${clipKey(p, i, q, engine)}.mp4`);
export const videoFile = (p: Project, q: Quality) => projectDir(p.id, q === 'final' ? 'final.mp4' : 'preview.mp4');
/** Which exact version of the project a finished file shows. */
export const contentKey = (p: Project, engine = engineHash()) => hash([p.scenes.map((_, i) => clipKey(p, i, 'final', engine)), p.settings.audio, Object.values(p.voices).map((v) => v.hash)]);

export async function renderScene(p: Project, i: number, q: Quality, report: Report): Promise<string> {
  const f = clipFile(p, i, q);
  if (!fs.existsSync(f)) await renderClip(propsFor(p, i), f, { ...QUALITY[q], onProgress: (k) => report({ stage: 'render', message: `Drawing scene ${i + 1}`, percent: k }) });
  return f;
}
/** Written into the file itself. The upload page still has to be filled in by a person. */
export const aiLabel = (p: Project) => { const v = p.scenes.map((s) => p.voices[s.id]?.provider); return `AI-generated script and animation${v.some((x) => x && x !== 'recording' && x !== 'silent') ? ', synthetic voice' : ''}. Made with Stickman AI Studio.`; };
export async function renderVideo(p: Project, q: Quality, report: Report): Promise<string> {
  await ensureVoices(p, report); saveProject(p);
  const audio = await mixAudio(p, report), engine = engineHash(), v = resolveVideo(p);
  const files = p.scenes.map((_, i) => clipFile(p, i, q, engine)), todo = files.map((f, i) => ({ f, i })).filter(({ f }) => !fs.existsSync(f));
  const total = todo.reduce((n, { i }) => n + v.scenes[i].frames, 0) || 1; let done = 0;
  report({ stage: 'render', message: todo.length ? `Drawing ${todo.length} of ${files.length} scenes (${files.length - todo.length} unchanged)` : 'Every scene is already drawn', percent: 0 });
  for (const { f, i } of todo) {
    const n = v.scenes[i].frames;
    await renderClip(propsFor(p, i), f, { ...QUALITY[q], onProgress: (k) => report({ stage: 'render', message: `Drawing scene ${i + 1}/${files.length}`, percent: (done + n * k) / total }) });
    done += n;
  }
  report({ stage: 'assemble', message: 'Joining scenes and sound' });
  const list = projectDir(p.id, 'clips', `list-${q}.txt`), out = videoFile(p, q), tmp = out.replace('.mp4', '.tmp.mp4');
  fs.writeFileSync(list, files.map((f) => `file '${path.resolve(f).replace(/'/g, "'\\''")}'`).join('\n'));
  await ffmpeg(['-f', 'concat', '-safe', '0', '-i', list, '-i', audio, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-metadata', `title=${p.script.title}`, '-metadata', `comment=${aiLabel(p)}`, '-t', String(v.seconds), '-movflags', '+faststart', tmp]);
  moveFile(tmp, out);
  fs.writeFileSync(out.replace('.mp4', '.key'), contentKey(p, engine));
  tidy(p, engine);
  if (p.status !== 'approved' || q === 'final') p.status = q === 'final' ? 'rendered' : 'previewed';
  saveProject(p);
  return out;
}
/** Keep clips used by the current version and anything from the last two weeks, so undo is instant. */
function tidy(p: Project, engine: string) {
  const dir = projectDir(p.id, 'clips'), live = new Set(p.scenes.flatMap((_, i) => (['preview', 'final'] as const).map((q) => path.basename(clipFile(p, i, q, engine)))));
  for (const f of fs.readdirSync(dir)) if (f.endsWith('.mp4') && !live.has(f) && Date.now() - fs.statSync(path.join(dir, f)).mtimeMs > 14 * 864e5) fs.rmSync(path.join(dir, f));
}
export function isCurrent(p: Project, q: Quality) { const k = videoFile(p, q).replace('.mp4', '.key'); return fs.existsSync(videoFile(p, q)) && fs.existsSync(k) && fs.readFileSync(k, 'utf8') === contentKey(p); }
/** The only way a video leaves the project folder: a person approves it. Nothing is uploaded anywhere. */
export function approve(p: Project, ticked: string[]): string {
  if (!fs.existsSync(videoFile(p, 'final'))) throw new Error('Render the final video first: npm run render');
  if (!isCurrent(p, 'final')) throw new Error('The project changed after the last render. Run "npm run render" again, watch it, then approve.');
  const rules = publishingRules(), left = missingRules(ticked, rules);
  if (left.length) throw new Error(`Confirm every publishing rule before approving. Still open: ${left.map((r) => r.title.replace(/\.$/, '')).join('; ')}`);
  fs.mkdirSync(config.renders, { recursive: true });
  const out = path.join(config.renders, `${p.id}-${p.settings.format}.mp4`);
  fs.copyFileSync(videoFile(p, 'final'), out); p.status = 'approved'; p.approval = { at: new Date().toISOString(), rules: rules.map((r) => r.title) }; saveProject(p);
  return out;
}
