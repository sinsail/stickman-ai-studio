/** Chatterbox: open-source speech that can copy a voice from a short recording. It is a Python program, kept running beside the studio. */
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { config, p as root } from '../core/config';
import { findCommand, moveFile } from '../core/platform';
import type { Report } from '../core/progress';
import { hash } from '../core/store';
import { decode, writeWav } from '../audio/pcm';
import { hasModel, kokoro } from './local';

// Pinned, so everyone gets the versions this was tested with. The PyPI release does not include Nano yet.
const CODE = 'https://github.com/resemble-ai/chatterbox/archive/ab55923c27757c90cfcc407baa57dc25a7d25217.zip';
export const CHATTERBOX = {
  nano: { repo: 'ResembleAI/chatterbox-nano', revision: '71ccd1d0081b430592cea481f4307e764e07bc64', weights: 't3_nano_v1.safetensors', size: '1.9 GB', what: 'fast enough without a graphics card' },
  turbo: { repo: 'ResembleAI/chatterbox-turbo', revision: '749d1c1a46eb10492095d68fbcf55691ccf137cd', weights: 't3_turbo_v1.safetensors', size: '3 GB', what: 'fuller sound, needs a graphics card' },
} as const;
export type ChatterboxModel = keyof typeof CHATTERBOX;
const home = (...x: string[]) => path.join(config.models, 'chatterbox', ...x);
const python = () => home('venv', ...(process.platform === 'win32' ? ['Scripts', 'python.exe'] : ['bin', 'python']));
const installed = (m: ChatterboxModel) => fs.existsSync(python()) && fs.existsSync(home(m, 'ready'));
/** The model in use: the one asked for, else the best one installed. */
export function chatterboxModel(): ChatterboxModel | null {
  const want = config.chatterbox.model;
  if (want !== 'auto') return installed(want) ? want : null;
  return installed('turbo') ? 'turbo' : installed('nano') ? 'nano' : null;
}

// ---- Voices ----
const AUDIO = ['wav', 'mp3', 'm4a', 'ogg', 'flac', 'webm'];
const NAME = /^[a-z0-9][a-z0-9-]{0,40}$/;
/** Your own voices: a recording in assets/voices. Its file name is the voice name; a role name such as "host" or "kid" recasts that role. */
export const ownVoices = () => (fs.existsSync(config.voices) ? fs.readdirSync(config.voices).filter((f) => AUDIO.includes(path.extname(f).slice(1).toLowerCase()) && NAME.test(path.parse(f).name)).map((f) => path.parse(f).name).sort() : []);
const ownVoice = (name: string) => AUDIO.map((x) => path.join(config.voices, `${name}.${x}`)).find((f) => fs.existsSync(f));

export async function addVoice(file: string, name: string): Promise<string> {
  const id = name.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
  if (!NAME.test(id)) throw new Error('Give the voice a short name, such as "sam".');
  const pcm = await decode(file, 24000), seconds = pcm.length / 24000;
  if (seconds < 6) throw new Error(`That recording is ${seconds.toFixed(1)} s. Chatterbox needs at least 6 s of one person talking; 10 to 15 s is best.`);
  fs.mkdirSync(config.voices, { recursive: true });
  const old = ownVoice(id); if (old) fs.rmSync(old);
  await writeWav(path.join(config.voices, `${id}.wav`), pcm.subarray(0, 24000 * 20), 24000);
  return id;
}
const PASSAGE = 'Here is something I have been thinking about all week. Most things look simple from far away, and then you walk a little closer. So let me show you what I found, one small step at a time, and you can tell me what you think.';
/** What a voice should sound like: your recording, else a clip of the matching Kokoro voice so the cast stay distinct, else Chatterbox's own voice. */
export type VoiceRef = { file: string } | { sid: number } | null;
export function voiceRef(role: string, chosen: string, sidOf: (name: string) => number | undefined): VoiceRef {
  const named = chosen && NAME.test(chosen) ? ownVoice(chosen) : undefined; if (named) return { file: named };
  const sid = chosen ? sidOf(chosen) : undefined; if (sid !== undefined && hasModel('kokoro')) return { sid };
  const own = ownVoice(role); if (own) return { file: own };
  return role !== 'host' && hasModel('kokoro') ? { sid: config.kokoro.voices[role] ?? config.kokoro.voices.host } : null;
}
const seen = new Map<string, string>();
/** Identifies the voice in a take's hash, so replacing a recording speaks the lines again. */
export function refKey(r: VoiceRef): string {
  if (!r) return 'built-in'; if ('sid' in r) return `kokoro-${r.sid}`;
  const st = fs.statSync(r.file), k = `${r.file}:${st.size}:${st.mtimeMs}`;
  if (!seen.has(k)) seen.set(k, hash(fs.readFileSync(r.file).toString('base64')));
  return seen.get(k)!;
}
async function refFile(r: VoiceRef): Promise<string> {
  if (!r) return '';
  const f = path.join(config.cache, 'voices', `${refKey(r)}.wav`);
  if (!fs.existsSync(f)) {
    const a = 'sid' in r ? await kokoro(PASSAGE, r.sid, 1) : { pcm: await decode(r.file, 24000), rate: 24000 }, tmp = `${f}.${process.pid}.tmp`;
    await writeWav(tmp, a.pcm, a.rate); moveFile(tmp, f);
  }
  return f;
}

// ---- The running program ----
interface Reply { id?: number; ok?: boolean; error?: string; fatal?: string; ready?: boolean; device?: string }
interface Worker { child: ChildProcess; ask: (q: object) => Promise<Reply>; model: ChatterboxModel }
let worker: Promise<Worker> | null = null, idle: NodeJS.Timeout | undefined;
function start(model: ChatterboxModel): Promise<Worker> {
  return new Promise((res, rej) => {
    const threads = Math.max(1, Math.min(8, os.cpus().length));
    const child = spawn(python(), [root('src/voiceover/chatterbox_worker.py'), home(model), model, config.chatterbox.device, String(threads)], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, env: { ...process.env, PYTHONUNBUFFERED: '1', PYTHONIOENCODING: 'utf-8' } });
    let id = 0, err = ''; const waiting = new Map<number, { res: (r: Reply) => void; rej: (e: Error) => void }>();
    const die = (why: string) => { worker = null; const e = new Error(`Chatterbox stopped: ${why}`); rej(e); for (const w of waiting.values()) w.rej(e); waiting.clear(); };
    child.stderr!.on('data', (d) => { err = (err + d).slice(-2000); });
    child.stdin!.on('error', () => { /* reported by close */ });
    child.on('error', (e) => die(e.message));
    child.on('close', (code) => die(err.trim().split('\n').at(-1) || `exit code ${code}`));
    createInterface({ input: child.stdout! }).on('line', (l) => {
      let r: Reply; try { r = JSON.parse(l); } catch { return; }
      if (r.fatal) return die(r.fatal);
      if (r.ready) return res({ child, model, ask: (q) => new Promise((ok, no) => { waiting.set(++id, { res: ok, rej: no }); child.stdin!.write(`${JSON.stringify({ ...q, id })}\n`); }) });
      const w = waiting.get(r.id!); waiting.delete(r.id!); if (r.error) w?.rej(new Error(`Chatterbox: ${r.error}`)); else w?.res(r);
    });
  });
}
export async function closeChatterbox() { clearTimeout(idle); const w = worker; worker = null; if (w) (await w.catch(() => null))?.child.kill(); }

export async function chatterbox(text: string, ref: VoiceRef, seed: number): Promise<{ pcm: Float32Array; rate: number }> {
  const model = chatterboxModel(); if (!model) throw new Error('Chatterbox is not installed. Run: npm run setup:chatterbox');
  clearTimeout(idle);
  const file = await refFile(ref), out = path.join(os.tmpdir(), `chatterbox-${process.pid}-${hash([text, seed, Math.random()])}.wav`);
  worker ??= start(model);
  try { await (await worker).ask({ text, ref: file, seed, out }); return { pcm: await decode(out, 24000), rate: 24000 }; }
  // It holds a few gigabytes of memory, so let it go when nobody is making a video.
  finally { fs.rmSync(out, { force: true }); clearTimeout(idle); idle = setTimeout(() => void closeChatterbox(), 5 * 60_000); idle.unref(); }
}

// ---- Install ----
const VERSION = 'import sys; print("%d.%d" % sys.version_info[:2])';
export const hasNvidia = () => { const c = findCommand('nvidia-smi'); return spawnSync(c.file, ['-L'], { stdio: 'ignore', windowsHide: true }).status === 0; };
function findPython(): string[] {
  const all = [process.env.CHATTERBOX_PYTHON ? [process.env.CHATTERBOX_PYTHON] : [], ['python3.11'], ['python3.12'], ['python3.10'], ...(process.platform === 'win32' ? [['py', '-3.11'], ['py', '-3.12'], ['py', '-3.10']] : []), ['python3'], ['python']].filter((x) => x.length);
  for (const [f, ...a] of all) { const v = spawnSync(f, [...a, '-c', VERSION], { encoding: 'utf8', windowsHide: true }); if (v.status === 0 && /^3\.1[0-2]$/.test(v.stdout.trim())) return [f, ...a]; }
  throw new Error(`Chatterbox needs Python 3.10, 3.11 or 3.12. ${process.platform === 'win32' ? 'Install it with "winget install Python.Python.3.11"' : process.platform === 'darwin' ? 'Install it with "brew install python@3.11"' : 'Install it with your package manager (python3.11 and python3.11-venv)'}, open a new terminal and try again.`);
}
export async function setupChatterbox(report: Report, want?: ChatterboxModel) {
  const nvidia = hasNvidia(), model = want ?? (config.chatterbox.model !== 'auto' ? config.chatterbox.model : nvidia ? 'turbo' : 'nano'), m = CHATTERBOX[model];
  if (installed(model)) return report({ stage: 'setup', level: 'done', message: `Chatterbox ${model} already installed` });
  const run = (what: string, file: string, args: string[], env = {}) => new Promise<void>((res, rej) => {
    const c = spawn(file, args, { stdio: ['ignore', 'inherit', 'inherit'], windowsHide: true, env: { ...process.env, ...env } });
    c.on('error', rej); c.on('close', (code) => (code ? rej(new Error(`${what} failed. The lines above say why.`)) : res()));
  });
  if (!fs.existsSync(home('venv', 'ready'))) {
    const [py, ...a] = findPython(); fs.rmSync(home('venv'), { recursive: true, force: true }); fs.mkdirSync(home(), { recursive: true });
    report({ stage: 'setup', message: `Installing Chatterbox (${process.platform === 'linux' ? 'about 6 GB' : 'a few GB'} with PyTorch, this takes a while)` });
    await run('Creating the Python environment', py, [...a, '-m', 'venv', home('venv')]);
    const pip = (...x: string[]) => run('Installing Chatterbox', python(), ['-m', 'pip', 'install', '--quiet', '--disable-pip-version-check', ...x]);
    // On Windows the standard PyTorch has no graphics card support.
    if (process.platform === 'win32' && nvidia) await pip('torch==2.6.0', 'torchaudio==2.6.0', '--index-url', 'https://download.pytorch.org/whl/cu124');
    await pip(CODE, 'soundfile', 'setuptools<81');
    fs.writeFileSync(home('venv', 'ready'), CODE);
  }
  report({ stage: 'setup', message: `Downloading Chatterbox ${model} (${m.size})` });
  await run('Downloading the Chatterbox model', python(), ['-c', 'import sys; from huggingface_hub import snapshot_download as d; d(sys.argv[1], revision=sys.argv[2], local_dir=sys.argv[3], allow_patterns=sys.argv[4:])', m.repo, m.revision, home(model), '*.json', '*.txt', 'conds.pt', 've.safetensors', 's3gen_meanflow.safetensors', m.weights], { HF_HUB_DISABLE_XET: '1', HF_HUB_OFFLINE: '0' });
  fs.writeFileSync(home(model, 'ready'), m.revision);
  report({ stage: 'setup', level: 'done', message: `Chatterbox ${model} installed` });
}
