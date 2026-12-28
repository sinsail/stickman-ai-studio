/** Lifelike narration with Qwen3-TTS. Large and slow, but it can be told how to say a line. Free, and it runs on this computer. */
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { tokenize } from '../../animation-engine/cues';
import { type Emotion, LIFELIKE } from '../../core/catalog';
import { config } from '../../core/config';
import { Cancelled, checkCancelled, jobContext } from '../../core/job';
import { stopTree } from '../../core/platform';
import type { Report } from '../../core/progress';
import { resample } from '../../audio/pcm';
import { takeScore } from '../clone';
import { missingWords } from '../align';
import { hasModel, hear, transcribe } from '../local';
import { keepTake, readTake, takeFile, tidyTakes } from '../takes';

export const ACTORS = LIFELIKE;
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
/**
 * The stage direction for the narrator. Asking for feelings or a "surprising story" makes the model overact: long stops
 * and a voice that swings up and down. The words carry the feeling, so only a whisper is asked for.
 */
export function direction(emotions: Emotion[]) {
  const calm =
    'Speak at a normal conversational speed, relaxed and matter-of-fact, like someone chatting on a podcast. Keep the sentences flowing into each other with short pauses. Underplay everything.';
  return emotions.length && emotions.every((e) => e === 'whisper') ? `${calm} Almost whisper.` : calm;
}
/** Who plays the other characters when the narrator is lifelike. The host is played by the narrator's opposite number. */
const ROLES: Record<string, { voice: string; as: string; pitch: number }> = {
  host: { voice: '', as: 'an eager, slightly clumsy young man', pitch: 1 },
  kid: { voice: 'ono_anna', as: 'a small, curious child', pitch: 1 },
  professor: { voice: 'uncle_fu', as: 'an excitable older bookworm who loves odd facts', pitch: 1 },
  boss: { voice: 'dylan', as: 'a gruff, impatient boss with a deep voice', pitch: 0.92 },
  robot: { voice: 'sohee', as: 'a cheerful robot that speaks evenly and precisely', pitch: 1 },
  villain: { voice: 'eric', as: 'a sly theatrical villain with a low, smooth voice', pitch: 0.84 },
  nana: { voice: 'serena', as: 'a warm, blunt grandmother', pitch: 0.96 },
  friend: { voice: 'vivian', as: 'a quick, sceptical young woman', pitch: 1 },
};
export function castActor(role: string, narrator: string, emotions: Emotion[]) {
  const r = ROLES[role] ?? ROLES.host,
    feel = emotions.filter((e, i) => e !== emotions[i - 1]).map((e) => FEEL[e]);
  return {
    voice: r.voice || ACTORS.find((a) => a !== narrator.toLowerCase())!,
    how: `You are ${r.as} in a funny cartoon, talking to a friend. Speak natural American English, lively and quick, never like reading. Sound ${feel.join(', then ')}.`,
    pitch: r.pitch,
  };
}
export interface Passage {
  voice: string;
  text: string;
  how: string;
  /** Which reading of these words: another number gives another performance. */
  take: number;
}
const RATE = 24000,
  takeFor = (q: Passage) => takeFile(['qwen2', q.voice, q.text, q.how, q.take]);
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
function speak(items: (Omit<Passage, 'take'> & { file: string })[], seed: number): Promise<void> {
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
const GOOD = 0.8,
  /** Asking for several takes together costs about as much time as asking for one. */
  RETAKES = 4;
/** How much of the text was said. The quick listener mishears now and then, so a second one confirms a bad take. */
async function listen(text: string, pcm: Float32Array): Promise<number> {
  const seconds = pcm.length / RATE;
  if (seconds < 0.2) return 0;
  const low = resample(pcm, RATE, 16000),
    score = takeScore(text, await hear(low, 16000), seconds);
  if (score >= GOOD || seconds > 29 || !hasModel('whisper')) return score;
  const heard = await transcribe(low, 16000),
    words = tokenize(text).length,
    extra = Math.max(0, tokenize(heard).length / words - 1.2);
  return Math.max(score, 1 - missingWords(text, heard).length / words - extra);
}
/** Speak passages several at a time, which is much faster than one by one. Each is listened to, and a bad take is redone. */
export async function rehearse(all: Passage[], report: Report): Promise<void> {
  if (!hasActor()) throw new Error('The lifelike voices are not installed. Install them on the Setup page.');
  const unique = new Map(all.map((q) => [takeFor(q), q]));
  let todo = [...unique]
    .filter(([f]) => !fs.existsSync(f))
    .map(([file, q]) => ({ ...q, file, best: null as { pcm: Float32Array; score: number } | null }));
  if (!todo.length) return;
  tidyTakes();
  fs.mkdirSync(path.dirname(todo[0].file), { recursive: true });
  const total = todo.length,
    size = small ? 4 : 8;
  let ready = 0;
  const tell = () =>
    report({ stage: 'voice', message: `Narrating, ${ready} of ${total} passages`, percent: ready / total });
  tell();
  for (const last of [false, true]) {
    const again: typeof todo = [];
    for (const group of groups(todo, last ? size / RETAKES : size)) {
      const drafts = group.flatMap((q) =>
        Array.from({ length: last ? RETAKES : 1 }, (_, k) => ({ q, file: `${q.file}.${process.pid}.${k}` })),
      );
      await speak(
        drafts.map(({ q: { voice, text, how }, file }) => ({ voice, text, how, file })),
        (5 + Number(last) * 101 + group.reduce((n, q) => n + q.take, 0) * 1009) % 2 ** 31,
      );
      for (const { q, file } of drafts) {
        const pcm = readTake(file);
        fs.rmSync(file, { force: true });
        if (q.best && q.best.score >= GOOD) continue;
        const score = await listen(q.text, pcm);
        if (!q.best || score > q.best.score) q.best = { pcm, score };
      }
      for (const q of group)
        if (last || q.best!.score >= GOOD) {
          keepTake(q.file, q.best!.pcm);
          ready++;
        } else again.push(q);
      tell();
    }
    todo = again;
  }
}
/** One passage, from the takes made by rehearse() when there is one. */
export async function actorSpeech(q: Passage): Promise<{ pcm: Float32Array; rate: number }> {
  if (!fs.existsSync(takeFor(q))) await rehearse([q], () => {});
  return { pcm: readTake(takeFor(q)), rate: RATE };
}
