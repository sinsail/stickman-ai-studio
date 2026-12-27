/** The creator's own voice, copied on this computer from a short recording. Free, and the recording never leaves the computer. */
import { fork, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bounds, decode, ffmpeg, resample, rmsOf, SR, writeWav } from '../audio/pcm';
import { config, ROOT } from '../core/config';
import { Cancelled, jobContext } from '../core/job';
import { hash } from '../core/store';
import { alignWords, scriptWords } from './align';
import type { SpeakReply, SpeakRequest } from './clone-worker';
import { hear } from './local';
import { keepTake, readTake, takeFile, tidyTakes } from './takes';

/** What the narrator setting holds when the creator's own voice is chosen. */
export const MY_VOICE = 'my-voice';
export const CLONE = {
  what: 'voice copying',
  size: '730 MB',
  dir: 'chatterbox-turbo-q4',
  url: 'https://huggingface.co/ResembleAI/chatterbox-turbo-ONNX/resolve/d21799bd0354adb85e348b8a0442a8405110a2cf',
  files: [
    'tokenizer.json',
    'tokenizer_config.json',
    ...['embed_tokens', 'language_model', 'speech_encoder', 'conditional_decoder'].flatMap((n) => [
      `onnx/${n}_q4.onnx`,
      `onnx/${n}_q4.onnx_data`,
    ]),
  ],
};
const RATE = 24000,
  /** The model listens to 15 seconds at most, and refuses less than five. */
  LISTEN = 15,
  SHORTEST = 6;
export const clonePath = (f = '') => path.join(config.models, CLONE.dir, path.basename(f));
export const hasClone = () => CLONE.files.every((f) => fs.existsSync(clonePath(f)));
const voiceFile = () => path.join(config.style, 'my-voice.f32');
export const hasMyVoice = () => fs.existsSync(voiceFile());

let print: { at: number; id: string } | undefined;
/** Changes when the creator records a new voice, so narration made with the old one is spoken again. */
export function myVoiceId() {
  if (!hasMyVoice()) return 'none';
  const at = fs.statSync(voiceFile()).mtimeMs;
  if (print?.at !== at) print = { at, id: hash(fs.readFileSync(voiceFile()).toString('base64')) };
  return print.id;
}

/** Keep the clearest part of a recording: from the first word, 15 seconds, at an even level. */
export function pickVoice(pcm: Float32Array): Float32Array {
  const [a, b] = bounds(pcm, RATE),
    seconds = (b - a) / RATE;
  if (seconds < SHORTEST)
    throw new Error(
      `That recording has ${Math.max(0, seconds).toFixed(0)} seconds of speech. Record at least 10 seconds, and 15 to 20 is best.`,
    );
  const part = pcm.slice(a, Math.min(b, a + LISTEN * RATE)),
    level = rmsOf(part);
  if (level < 0.002) throw new Error('That recording is almost silent. Move closer to the microphone and try again.');
  if (part.reduce((n, x) => n + Number(Math.abs(x) > 0.985), 0) > part.length * 0.002)
    throw new Error('That recording is too loud and crackles. Move back from the microphone a little and try again.');
  const peak = part.reduce((m, x) => Math.max(m, Math.abs(x)), 0),
    gain = Math.min(0.06 / level, 0.95 / peak);
  return part.map((x) => x * gain);
}
export async function saveMyVoice(recording: string) {
  const voice = pickVoice(await decode(recording, RATE));
  fs.mkdirSync(config.style, { recursive: true });
  fs.writeFileSync(voiceFile(), Buffer.from(voice.buffer, voice.byteOffset, voice.byteLength));
}
export function removeMyVoice() {
  fs.rmSync(voiceFile(), { force: true });
  const samples = path.join(config.cache, 'voices');
  if (fs.existsSync(samples))
    for (const f of fs.readdirSync(samples)) if (f.startsWith(MY_VOICE)) fs.rmSync(path.join(samples, f));
}

/** An idle voice must not keep the studio's own process from ending. */
function hold(c: ChildProcess, on: boolean) {
  for (const x of [c, c.channel, c.stderr as unknown as { ref(): void; unref(): void }]) x?.[on ? 'ref' : 'unref']();
}
let child: ChildProcess | undefined,
  nextId = 1,
  idle: NodeJS.Timeout | undefined;
const waiting = new Map<number, { done: (pcm: Float32Array) => void; fail: (e: Error) => void }>();
function worker(): ChildProcess {
  if (child) return child;
  const c = fork(fileURLToPath(new URL('./clone-worker.ts', import.meta.url)), [], {
    cwd: ROOT,
    execArgv: ['--import', 'tsx'],
    serialization: 'advanced',
    stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
  });
  let said = '';
  c.stderr!.on('data', (d) => (said = (said + d).slice(-2000)));
  c.on('message', (r: SpeakReply) => {
    const w = waiting.get(r.id);
    waiting.delete(r.id);
    if (!waiting.size) {
      idle = setTimeout(stop, 60_000).unref();
      hold(c, false);
    }
    if ('error' in r) w?.fail(new Error(`Your voice copy could not speak: ${r.error}`));
    else w?.done(r.pcm);
  });
  const ended = (why: string) => {
    if (child !== c) return;
    child = undefined;
    const all = [...waiting.values()];
    waiting.clear();
    for (const w of all) w.fail(new Error(`Your voice copy stopped working. ${why}`.trim()));
  };
  c.on('error', (e) => ended(e.message));
  c.on('exit', () => ended(said.trim().split('\n').at(-1) ?? ''));
  return (child = c);
}
/** Frees about 1.5 GB of memory. The next line starts it again. */
function stop() {
  const c = child;
  child = undefined;
  c?.kill();
}
function ask(text: string, seed: number): Promise<Float32Array> {
  const { signal } = jobContext();
  if (signal?.aborted) throw new Cancelled();
  clearTimeout(idle);
  return new Promise<Float32Array>((done, fail) => {
    const id = nextId++,
      halt = () => {
        const all = [...waiting.values()];
        waiting.clear();
        stop();
        for (const w of all) w.fail(new Cancelled());
      };
    const over = () => signal?.removeEventListener('abort', halt);
    signal?.addEventListener('abort', halt, { once: true });
    waiting.set(id, {
      done: (pcm) => (over(), done(pcm)),
      fail: (e) => (over(), fail(e)),
    });
    const q: SpeakRequest = { id, dir: clonePath(), voice: voiceFile(), text, seed };
    const c = worker();
    hold(c, true);
    c.send(q);
  });
}

/** Sentences together up to a length the model reads reliably, starting with a capital and ending with a stop. */
export function speakable(text: string, most = 260): string[] {
  const out: string[] = [];
  for (const s of text
    .replace(/\s+/g, ' ')
    .trim()
    .match(/[^.!?]+(?:[.!?]+["')\]]*|$)\s*/g) ?? []) {
    const last = out.at(-1);
    if (last !== undefined && last.length + s.length < most) out[out.length - 1] = last + s;
    else out.push(s);
  }
  return out
    .map((s) => s.trim())
    .filter((s) => /[\p{L}\p{N}]/u.test(s))
    .map((s) => s[0].toUpperCase() + s.slice(1) + (/[.!?,"')\]]$/.test(s) ? '' : '.'));
}
/** How much of the text was really said, minus a penalty for extra words. Now and then the model skips or repeats something. */
export function takeScore(text: string, heard: { w: string; s: number; e: number }[], seconds: number) {
  const words = scriptWords([{ text }]);
  if (!words.length) return 1;
  return alignWords(words, heard, 0, seconds).confidence - Math.max(0, heard.length / words.length - 1.2);
}
const TRIES = 3,
  GOOD = 0.85;
/** Speak in the creator's voice. Every take is listened to, and a bad one is spoken again. */
export async function cloneSpeech(text: string, speed: number, take = 0): Promise<Float32Array> {
  if (!hasMyVoice()) throw new Error('There is no copy of your voice yet. Make one on the Setup page.');
  if (!hasClone()) throw new Error('Voice copying is not installed. Open the Setup page and make your voice again.');
  tidyTakes();
  const parts: Float32Array[] = [];
  for (const part of speakable(text)) {
    const file = takeFile(['clone1', myVoiceId(), part, take]);
    let best = fs.existsSync(file) ? { pcm: readTake(file), score: 1 } : undefined;
    const known = Boolean(best);
    for (let i = 0; i < TRIES && (best?.score ?? 0) < GOOD; i++) {
      const pcm = await ask(part, 7 + i * 101 + take * 1009),
        score = takeScore(part, await hear(resample(pcm, RATE, 16000), 16000), pcm.length / RATE);
      if (!best || score > best.score) best = { pcm, score };
    }
    if (!known) keepTake(file, best!.pcm);
    if (parts.length) parts.push(new Float32Array(0.12 * RATE));
    parts.push(best!.pcm);
  }
  const all = new Float32Array(parts.reduce((n, x) => n + x.length, 0));
  let o = 0;
  for (const x of parts) {
    all.set(x, o);
    o += x.length;
  }
  return stretch(all, speed);
}
/** 24 kHz speech at the studio's rate, faster or slower without changing how high the voice sounds. */
export async function stretch(pcm: Float32Array, speed: number) {
  if (Math.abs(speed - 1) < 0.02) return resample(pcm, RATE, SR);
  const base = path.join(config.cache, 'voices', `speed-${process.pid}-${nextId++}`),
    from = `${base}-a.wav`,
    to = `${base}-b.wav`;
  try {
    await writeWav(from, pcm, RATE);
    await ffmpeg(['-i', from, '-af', `atempo=${Math.min(2, Math.max(0.5, speed)).toFixed(3)}`, to]);
    return await decode(to);
  } finally {
    for (const f of [from, to]) fs.rmSync(f, { force: true });
  }
}
