/** Lifelike narration with Qwen3-TTS. Large and slow, but it can be told how to say a line. Free, and it runs on this computer. */
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import type { Emotion } from '../../core/catalog';
import { config } from '../../core/config';
import { Cancelled, checkCancelled, jobContext } from '../../core/job';
import { stopTree } from '../../core/platform';
import type { Report } from '../../core/progress';
import { hash } from '../../core/store';
import { resample } from '../../audio/pcm';
import { takeScore } from '../clone';
import { hear } from '../local';

export const ACTORS = ['aiden', 'ryan'];
export const isActor = (name: string) => ACTORS.includes(name.toLowerCase());
export const ACTOR = {
  size: '6 GB',
  url: 'https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice/resolve/0c0e3051f131929182e2c023b9537f8b1c68adfe',
  files: [
    'config.json',
    'generation_config.json',
    'merges.txt',
    'preprocessor_config.json',
    'tokenizer_config.json',
    'vocab.json',
    'speech_tokenizer/config.json',
    'speech_tokenizer/configuration.json',
    'speech_tokenizer/preprocessor_config.json',
    'speech_tokenizer/model.safetensors',
    'model.safetensors',
  ],
};
const windows = process.platform === 'win32',
  here = (f: string) => fileURLToPath(new URL(f, import.meta.url));
export const actorPath = (...f: string[]) => path.join(config.models, 'qwen3-tts', ...f);
export const actorPython = () => actorPath('python', ...(windows ? ['Scripts', 'python.exe'] : ['bin', 'python']));
export const actorRequirements = here('./requirements.txt');
/** Written last, so a half-finished installation is not mistaken for a finished one. */
export const actorMark = () => actorPath('installed.txt');
export const hasActor = () =>
  fs.existsSync(actorMark()) && ACTOR.files.every((f) => fs.existsSync(actorPath('model', f)));

const FEEL: Record<Emotion, string> = {
  neutral: 'relaxed and warm',
  excited: 'genuinely excited, a little faster',
  curious: 'curious, as if working it out while talking',
  dramatic: 'quiet and tense, taking your time',
  playful: 'amused, with a smile in the voice',
  serious: 'sincere and calm',
  warm: 'kind and close',
  whisper: 'almost whispering',
  urgent: 'urgent and quick',
  sarcastic: 'dry and teasing',
};
/** The stage direction for a passage. Its feelings follow the order in which the script changes them. */
export function direction(emotions: Emotion[]) {
  const feel = emotions.filter((e, i) => e !== emotions[i - 1]).map((e) => FEEL[e]);
  return `Talk like a friend telling a surprising story across the table, with natural breaths, small pauses and changing speed. Sound ${feel.join(', then ')}. Never sound like an announcer or like you are reading.`;
}
export interface Passage {
  voice: string;
  text: string;
  how: string;
}
const RATE = 24000,
  /** A passage that went well is not spoken again if the work is stopped halfway. */
  fileFor = (q: Passage) => path.join(config.cache, 'voices', 'lines', `${hash(['qwen1', q])}.f32`);
const read = (f: string) => {
  const b = fs.readFileSync(f);
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
};
/** The model makes 12.5 sounds a second. This is enough for very slow speech, and stops a take that never ends. */
export const mostSounds = (text: string) => Math.ceil((text.split(/\s+/).length / 1.4 + 4) * 12.5);

let child: ChildProcess | undefined,
  nextId = 1,
  idle: NodeJS.Timeout | undefined;
const waiting = new Map<number, { done: () => void; fail: (e: Error) => void }>();
const small = os.totalmem() < 14e9;
function hold(c: ChildProcess, on: boolean) {
  for (const x of [c, c.stdin, c.stdout, c.stderr] as unknown as { ref?(): void; unref?(): void }[])
    x?.[on ? 'ref' : 'unref']?.();
}
function worker(): ChildProcess {
  if (child) return child;
  const c = spawn(actorPython(), ['-u', here('./speak.py'), actorPath('model'), small ? 'small' : 'full'], {
    windowsHide: true,
    env: { ...process.env, PYTHONUTF8: '1', PYTHONNOUSERSITE: '1' },
  });
  let said = '';
  c.stderr.on('data', (d) => (said = (said + d).slice(-3000)));
  c.stdin.on('error', () => {});
  createInterface({ input: c.stdout }).on('line', (line) => {
    const r = JSON.parse(line) as { id: number; error?: string },
      w = waiting.get(r.id);
    waiting.delete(r.id);
    if (r.id && !waiting.size) {
      idle = setTimeout(stop, 10_000).unref();
      hold(c, false);
    }
    if (r.error) w?.fail(new Error(`The lifelike voice could not speak: ${r.error}`));
    else w?.done();
  });
  const ended = (why: string) => {
    if (child !== c) return;
    child = undefined;
    const all = [...waiting.values()];
    waiting.clear();
    for (const w of all) w.fail(new Error(`The lifelike voice stopped working. ${why}`.trim()));
  };
  c.on('error', (e) => ended(e.message));
  c.on('exit', (code, signal) =>
    ended(
      signal === 'SIGKILL' || code === 137
        ? 'The computer ran out of memory. Close other programs, or choose another narrator.'
        : (said.trim().split('\n').at(-1) ?? ''),
    ),
  );
  return (child = c);
}
/** Frees several GB of memory, which drawing the video needs. The next line starts it again. */
function stop() {
  const c = child;
  child = undefined;
  if (c) stopTree(c);
}
function speak(items: (Passage & { file: string })[], seed: number): Promise<void> {
  const { signal } = jobContext();
  checkCancelled();
  clearTimeout(idle);
  return new Promise((done, fail) => {
    const id = nextId++,
      halt = () => {
        const all = [...waiting.values()];
        waiting.clear();
        stop();
        for (const w of all) w.fail(new Cancelled());
      },
      over = () => signal?.removeEventListener('abort', halt);
    signal?.addEventListener('abort', halt, { once: true });
    waiting.set(id, { done: () => (over(), done()), fail: (e) => (over(), fail(e)) });
    const c = worker();
    hold(c, true);
    c.stdin!.write(`${JSON.stringify({ id, seed, items, most: Math.max(...items.map((q) => mostSounds(q.text))) })}\n`);
  });
}
/** Passages of similar length together, because a group takes as long as its longest one. */
export function groups<T extends { text: string }>(items: T[], size: number): T[][] {
  const sorted = [...items].sort((a, b) => a.text.length - b.text.length),
    out: T[][] = [];
  for (let i = 0; i < sorted.length; i += size) out.push(sorted.slice(i, i + size));
  return out;
}
const TRIES = 3,
  GOOD = 0.8;
/** Speak passages several at a time, which is much faster than one by one. Each is listened to, and a bad take is redone. */
export async function rehearse(all: Passage[], report: Report): Promise<void> {
  if (!hasActor()) throw new Error('The lifelike voices are not installed. Install them on the Setup page.');
  const unique = new Map(all.map((q) => [fileFor(q), q]));
  let todo = [...unique].filter(([f]) => !fs.existsSync(f)).map(([file, q]) => ({ ...q, file, score: -1 }));
  if (!todo.length) return;
  fs.mkdirSync(path.dirname(todo[0].file), { recursive: true });
  const total = todo.length;
  let ready = 0;
  const tell = () =>
    report({ stage: 'voice', message: `Narrating, ${ready} of ${total} passages`, percent: ready / total });
  tell();
  for (let attempt = 0; attempt < TRIES && todo.length; attempt++) {
    const again: typeof todo = [];
    for (const group of groups(todo, small ? 4 : 8)) {
      const takes = group.map((q) => ({ ...q, file: `${q.file}.${attempt}` }));
      await speak(takes, 5 + attempt * 101);
      for (const [i, q] of group.entries()) {
        const pcm = read(takes[i].file),
          score = takeScore(q.text, await hear(resample(pcm, RATE, 16000), 16000), pcm.length / RATE),
          best = `${q.file}.best`;
        if (score > q.score) {
          fs.rmSync(best, { force: true });
          fs.renameSync(takes[i].file, best);
          q.score = score;
        } else fs.rmSync(takes[i].file);
        if (score < GOOD && attempt < TRIES - 1) again.push(q);
        else {
          fs.renameSync(best, q.file);
          ready++;
        }
      }
      tell();
    }
    todo = again;
  }
}
/** One passage, from the takes made by rehearse() when there is one. */
export async function actorSpeech(q: Passage): Promise<{ pcm: Float32Array; rate: number }> {
  if (!fs.existsSync(fileFor(q))) await rehearse([q], () => {});
  return { pcm: read(fileFor(q)), rate: RATE };
}
/** The finished scene holds the sound now. */
export const forgetPassage = (q: Passage) => fs.rmSync(fileFor(q), { force: true });
