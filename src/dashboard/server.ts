/** Local web dashboard. It listens on this computer only, runs one job at a time and never uploads a video. */
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import * as esbuild from 'esbuild';
import { config, p as root } from '../core/config';
import type { Progress } from '../core/progress';
import { publishingRules } from '../core/publishing';
import { ProjectInput, Settings, type Project } from '../core/schema';
import { commitProject, history, listProjects, loadProject, projectDir, redo, restore, undo } from '../core/store';
import { mixAudio } from '../audio/mix';
import { checkProject } from '../quality';
import { approve, isCurrent, videoFile, type Quality } from '../render';
import { closeBrowser } from '../render/engine';
import { brain } from '../scriptwriter/llm';
import { factStatus } from '../factcheck';
import { acceptClaim, createProject, factCheck, produce, sampleProject, saveProject, thumbnails, writeScriptDoc } from '../studio';
import { editProject, regenerateScene } from '../video-editor';
import { ensureVoices, importRecording, narratorChoices } from '../voiceover';
import { addVoice, chatterboxModel, closeChatterbox, ownVoices } from '../voiceover/chatterbox';
import { hasModel } from '../voiceover/local';

const app = express(), PORT = config.port, uploads = path.join(config.cache, 'uploads');
fs.mkdirSync(uploads, { recursive: true });
const upload = multer({ storage: multer.diskStorage({ destination: uploads, filename: (_q, f, cb) => cb(null, `${Date.now()}-${path.basename(f.originalname).replace(/[^\w.-]+/g, '_').slice(-80)}`) }), limits: { fileSize: 300e6, files: 8 } });

// Only pages served from this computer may talk to the studio.
app.use((q, r, next) => {
  const local = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/, o = q.headers.origin;
  if (!local.test(q.headers.host ?? '') || (o && !local.test(o.replace(/^https?:\/\//, '')))) return void r.status(403).send('The dashboard only answers on this computer.');
  next();
});
app.use(express.json({ limit: '2mb' }));

interface Job { id: number; label: string; projectId?: string; state: 'running' | 'done' | 'failed'; log: (Progress & { t: number })[]; message?: string; changed?: string[] }
let job: Job | null = null, seq = 0; const clients = new Set<Response>();
const send = () => { const d = `data: ${JSON.stringify(job)}\n\n`; for (const c of clients) c.write(d); };
function start(res: Response, label: string, projectId: string | undefined, work: (report: (p: Progress) => void) => Promise<Partial<Job> | void>) {
  if (job?.state === 'running') return void res.status(409).json({ error: `Still working on: ${job.label}. Wait for it to finish.` });
  const j: Job = (job = { id: ++seq, label, projectId, state: 'running', log: [] }); let last = 0;
  const report = (p: Progress) => {
    const prev = j.log.at(-1), e = { ...p, t: Date.now() };
    if (prev && prev.stage === p.stage && prev.percent !== undefined && p.percent !== undefined && !p.level && !prev.level) j.log[j.log.length - 1] = e; else j.log.push(e);
    if (Date.now() - last > 120 || p.level) { last = Date.now(); send(); }
  };
  send(); res.json({ job: j.id });
  work(report).then((r) => { Object.assign(j, r ?? {}); j.state = 'done'; }, (e: Error) => { j.state = 'failed'; j.message = e.message; console.error(e); }).finally(send);
}
const wrap = (f: (q: Request, r: Response) => unknown) => (q: Request, r: Response, next: NextFunction) => { Promise.resolve().then(() => f(q, r)).catch(next); };
const P = (q: Request) => loadProject(String(q.params.id));
const view = (p: Project) => {
  const qf = projectDir(p.id, 'quality.json'), dir = projectDir(p.id, 'thumbnails'), info = (q: Quality) => { const f = videoFile(p, q); return fs.existsSync(f) ? { url: `/api/projects/${p.id}/file/${path.basename(f)}?v=${Math.round(fs.statSync(f).mtimeMs)}`, current: isCurrent(p, q), mb: Math.round(fs.statSync(f).size / 1e5) / 10 } : null; };
  const h = history(p.id);
  return { project: p, rules: publishingRules(), facts: factStatus(p), history: h, canRedo: h.entries.some((e, i) => (e.from ?? h.entries[i - 1]?.version) === h.cursor && e.version !== h.cursor), preview: info('preview'), final: info('final'), qc: fs.existsSync(qf) ? JSON.parse(fs.readFileSync(qf, 'utf8')) : null, thumbs: fs.existsSync(dir) ? fs.readdirSync(dir).sort().map((f) => `/api/projects/${p.id}/file/thumbnails/${f}?v=${Math.round(fs.statSync(path.join(dir, f)).mtimeMs)}`) : [], exported: fs.existsSync(path.join(config.renders, `${p.id}-${p.settings.format}.mp4`)) };
};

app.get('/api/status', (_q, r) => void r.json({ brain: brain(), model: config.llm.model, elevenlabs: Boolean(config.elevenlabs.key), kokoro: hasModel('kokoro'), chatterbox: chatterboxModel(), ownVoices: ownVoices(), align: hasModel('align'), voices: narratorChoices().kokoro, sample: fs.existsSync(root('templates/sample.json')) }));
app.get('/api/events', (q, r) => { r.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' }); clients.add(r); r.write(`data: ${JSON.stringify(job)}\n\n`); const beat = setInterval(() => r.write(': \n\n'), 20000); q.on('close', () => { clearInterval(beat); clients.delete(r); }); });
app.get('/api/projects', (_q, r) => void r.json(listProjects().map((p) => ({ id: p.id, title: p.script.title, format: p.settings.format, status: p.status, scenes: p.scenes.length, updatedAt: p.updatedAt }))));
app.get('/api/projects/:id', wrap((q, r) => r.json(view(P(q)))));
app.get('/api/projects/:id/sound', wrap(async (q, r) => { const p = P(q); await ensureVoices(p, () => {}); const f = await mixAudio(p, () => {}); r.sendFile(path.resolve(f), { dotfiles: 'allow' }); }));
app.get('/api/projects/:id/file/*path', wrap((q, r) => {
  const dir = path.resolve(projectDir(String(q.params.id))), f = path.resolve(dir, ...(q.params.path as unknown as string[]));
  if (!f.startsWith(dir + path.sep) || !fs.existsSync(f)) return r.status(404).end();
  if (q.query.download) r.attachment(`${q.params.id}-${path.basename(f)}`);
  r.sendFile(f, { dotfiles: 'allow' });
}));

const num = (v: unknown) => (v === undefined || v === '' ? undefined : Number(v));
app.post('/api/create', upload.array('files'), wrap((q, r) => {
  const b = q.body as Record<string, string>;
  const input = ProjectInput.parse({ topic: b.topic ?? '', url: b.url || undefined, sourceFiles: ((q.files as Express.Multer.File[]) ?? []).map((f) => f.path), audience: b.audience || undefined, tone: b.tone || undefined, complexity: b.complexity || undefined, factCheck: b.factCheck || undefined, duration: num(b.duration) });
  const settings = Settings.parse({ format: b.format, style: b.style || undefined, voice: { provider: b.provider || 'auto', narrator: b.narrator ?? '' } });
  start(r, 'Making your video', undefined, async (report) => { const p = await createProject(input, settings, report); await thumbnails(p, report); return { projectId: p.id }; });
}));
app.post('/api/sample', wrap((_q, r) => r.json({ id: sampleProject().id })));
app.post('/api/projects/:id/edit', wrap((q, r) => { const p = P(q), text = String(q.body.text ?? '').trim(); if (!text) throw new Error('Say what you want to change.'); start(r, text, p.id, async (report) => { const e = await editProject(p, text, report); await ensureVoices(e.project, report); saveProject(e.project); writeScriptDoc(e.project); return { message: e.summary, changed: e.changed }; }); }));
app.post('/api/projects/:id/scenes/:scene', wrap((q, r) => { const p = P(q), s = String(q.params.scene), n = p.scenes.findIndex((x) => x.id === s) + 1; start(r, `New version of scene ${n}`, p.id, async (report) => { const e = await regenerateScene(p, s, String(q.body.instruction ?? ''), report); writeScriptDoc(e.project); return { message: e.summary, changed: e.changed }; }); }));
app.post('/api/projects/:id/settings', wrap((q, r) => {
  const p = P(q), b = q.body as Partial<Settings>, s = p.settings, next = Settings.parse({ ...s, ...b, format: s.format, subtitles: { ...s.subtitles, ...b.subtitles }, voice: { ...s.voice, ...b.voice }, audio: { ...s.audio, ...b.audio } });
  if (job?.state === 'running') return r.status(409).json({ error: 'Wait for the current job to finish.' });
  const voice = JSON.stringify(next.voice) !== JSON.stringify(s.voice), label = `Settings: ${Object.keys(b).join(', ')}`;
  p.settings = next; p.status = 'draft'; commitProject(p, label);
  if (voice) return start(r, 'Recording the new voice', p.id, async (report) => { await ensureVoices(p, report); saveProject(p); });
  r.json({ ok: true });
}));
for (const [name, f] of [['undo', undo], ['redo', redo]] as const) app.post(`/api/projects/:id/${name}`, wrap((q, r) => { if (job?.state === 'running') return r.status(409).json({ error: 'Wait for the current job to finish.' }); writeScriptDoc(f(String(q.params.id)).project); r.json({ ok: true }); }));
app.post('/api/projects/:id/restore/:v', wrap((q, r) => { if (job?.state === 'running') return r.status(409).json({ error: 'Wait for the current job to finish.' }); writeScriptDoc(restore(String(q.params.id), Number(q.params.v))); r.json({ ok: true }); }));
app.post('/api/projects/:id/render', wrap((q, r) => { const p = P(q), k: Quality = q.body.quality === 'final' ? 'final' : 'preview'; start(r, k === 'final' ? 'Rendering the final video' : 'Rendering a preview', p.id, async (report) => { const o = await produce(p, k, report); return { message: o.qc.ok ? 'Ready to watch.' : 'Rendered, but some checks failed.' }; }); }));
app.post('/api/projects/:id/thumbnails', wrap((q, r) => { const p = P(q); start(r, 'Drawing thumbnails', p.id, async (report) => { await thumbnails(p, report, Boolean(q.body.fresh)); }); }));
app.post('/api/projects/:id/check', wrap((q, r) => { const p = P(q); start(r, 'Checking quality', p.id, async (report) => { await checkProject(p, report); }); }));
app.post('/api/projects/:id/recording', upload.single('file'), wrap((q, r) => { const p = P(q), f = q.file; if (!f) throw new Error('Choose an audio file.'); start(r, 'Matching your recording to the script', p.id, async (report) => { const k = await importRecording(p, f.path, report, q.body.scene || undefined); p.status = 'draft'; commitProject(p, 'Own recording'); return { message: `Recognised ${Math.round(k * 100)}% of the script. Animation now follows your voice.` }; }); }));
app.delete('/api/projects/:id/recording', wrap((q, r) => { const p = P(q); start(r, 'Back to the generated voice', p.id, async (report) => { for (const k of Object.keys(p.voices)) if (p.voices[k].provider === 'recording') delete p.voices[k]; await ensureVoices(p, report); commitProject(p, 'Back to the generated voice'); }); }));
app.post('/api/projects/:id/facts', wrap((q, r) => { const p = P(q), fix = Boolean(q.body.fix); start(r, fix ? 'Correcting the script' : 'Checking the facts', p.id, async (report) => { const e = await factCheck(p, report, { fix }), open = factStatus(e.project)!.open.length; return { changed: e.changed, message: open ? `${open} claim${open === 1 ? '' : 's'} need your eye.` : 'No open problems in the facts.' }; }); }));
app.post('/api/projects/:id/facts/:n/accept', wrap((q, r) => { if (job?.state === 'running') return r.status(409).json({ error: 'Wait for the current job to finish.' }); acceptClaim(P(q), Number(q.params.n)); r.json({ ok: true }); }));
app.post('/api/voices', upload.single('file'), wrap(async (q, r) => { if (!q.file) throw new Error('Choose an audio file.'); try { if (q.body.allowed !== 'yes') throw new Error('Confirm that this is your voice, or that you have permission to use it.'); r.json({ id: await addVoice(q.file.path, String(q.body.name ?? '')) }); } finally { fs.rmSync(q.file.path, { force: true }); } }));
app.post('/api/projects/:id/approve', wrap((q, r) => { const p = P(q), qf = projectDir(p.id, 'quality.json'); if (fs.existsSync(qf) && JSON.parse(fs.readFileSync(qf, 'utf8')).ok === false) throw new Error('Some checks failed. Fix them and render again before approving.'); r.json({ file: approve(p, Array.isArray(q.body.rules) ? q.body.rules.map(String) : []) }); }));

app.use('/fonts', express.static(root('assets/fonts')));
app.use('/build', express.static(path.join(config.cache, 'web')));
app.get('/', (_q, r) => r.sendFile(root('src/dashboard/web/index.html')));
app.use((e: Error, _q: Request, r: Response, _n: NextFunction) => { r.status(400).json({ error: e.message }); });

await esbuild.build({ entryPoints: [root('src/dashboard/web/app.tsx')], bundle: true, outdir: path.join(config.cache, 'web'), jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' }, minify: true, loader: { '.json': 'json', '.css': 'css' }, external: ['/fonts/*'], logLevel: 'error' });
const server = app.listen(PORT, '127.0.0.1', () => console.log(`Stickman AI Studio is open at http://localhost:${PORT}\nWriting: ${brain()}   Voice: ${config.elevenlabs.key ? 'ElevenLabs' : chatterboxModel() ? 'Chatterbox (local)' : hasModel('kokoro') ? 'Kokoro (local)' : 'none, run npm run setup'}`));
server.on('error', (e: NodeJS.ErrnoException) => { console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is in use. Start with another: PORT=4400 npm run dashboard` : e.message); process.exit(1); });
for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => { void Promise.all([closeBrowser(), closeChatterbox()]).finally(() => process.exit(0)); });
