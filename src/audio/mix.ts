import { moveFile, tool } from '../core/platform';
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../core/config';
import type { Report } from '../core/progress';
import type { Project } from '../core/schema';
import { hash, projectDir } from '../core/store';
import { resolveVideo } from '../animation-engine/resolve';
import { elevenMusic, elevenSound } from '../voiceover/elevenlabs';
import { compose } from './music';
import { decode, ffmpeg, rmsOf, SR, writeWav } from './pcm';
import { planSounds } from './plan';
import { sound } from './synth';

const ENERGY: Record<string, number> = {
  hook: 0.4,
  setup: 0.55,
  curiosity: 0.5,
  story: 0.65,
  explanation: 0.6,
  interrupt: 0.95,
  payoff: 0.9,
  ending: 0.7,
};
const userFile = (dir: string, name: string) =>
  ['wav', 'mp3', 'ogg', 'm4a', 'flac']
    .map((x) => path.join(config.assets, dir, `${name}.${x}`))
    .find((f) => fs.existsSync(f));
const cloud = () => process.env.STUDIO_AUDIO === 'elevenlabs' && Boolean(config.elevenlabs.key);
const loaded = new Map<string, Promise<Float32Array>>();
/** Takes the sharp edge off the built-in sounds, so they sit behind the voice instead of cutting through it. */
function soften(x: Float32Array) {
  const out = Float32Array.from(x),
    a = 1 - Math.exp((-2 * Math.PI * 3200) / SR);
  for (let pass = 0; pass < 2; pass++)
    for (let i = 0, y = 0; i < out.length; i++) {
      y += a * (out[i] - y);
      out[i] = y;
    }
  return out;
}
/** Some effects are several times stronger than others. This brings the strong ones down to the level of the rest. */
function even(x: Float32Array) {
  const g = Math.min(1, 0.13 / Math.max(1e-4, rmsOf(x)));
  return x.map((q) => q * g);
}
/** Order: your own file in assets/sounds, then ElevenLabs if enabled, then the built-in synth. */
function effect(name: string): Promise<Float32Array> {
  if (!loaded.has(name))
    loaded.set(
      name,
      (async () => {
        const own = userFile('sounds', name);
        if (own) return decode(own);
        if (cloud()) {
          const f = path.join(config.cache, 'sfx', `${name}.mp3`);
          if (!fs.existsSync(f)) {
            fs.mkdirSync(path.dirname(f), { recursive: true });
            fs.writeFileSync(
              f,
              await elevenSound(`cartoon ${name.replace('_', ' ')} sound effect, short, clean, no music`),
            );
          }
          return decode(f);
        }
        return soften(sound(name));
      })().then(even),
    );
  return loaded.get(name)!;
}
async function musicFile(p: Project, seconds: number): Promise<string | undefined> {
  const own =
    ['mp3', 'wav', 'm4a', 'ogg'].map((x) => projectDir(p.id, `music.${x}`)).find((f) => fs.existsSync(f)) ??
    userFile('music', p.settings.audio.mood);
  if (own || !cloud()) return own;
  const f = projectDir(p.id, 'audio', `music-${hash([p.settings.audio.mood, p.script.musicNotes])}.mp3`);
  if (!fs.existsSync(f))
    fs.writeFileSync(
      f,
      await elevenMusic(
        `${p.settings.audio.mood} instrumental background music for an animated explainer. ${p.script.musicNotes}. Sits under narration, no vocals.`,
        seconds * 1000,
      ),
    );
  return f;
}

/** Everything that decides how the soundtrack sounds. The first entry changes whenever the mixing itself does. */
export const soundtrackKey = (p: Project) =>
  hash([
    'mix9',
    p.scenes,
    p.settings,
    Object.values(p.voices).map((x) => x.hash),
    ['mp3', 'wav', 'm4a', 'ogg'].map(
      (x) => fs.statSync(projectDir(p.id, `music.${x}`), { throwIfNoEntry: false })?.mtimeMs,
    ),
  ]);
/** A soundtrack is about 90 MB for eight minutes and quick to remake, so only the newest few are kept. */
function dropOldMixes(p: Project, keep = 3) {
  const dir = projectDir(p.id, 'audio'),
    old = fs
      .readdirSync(dir)
      .filter((f) => /^mix-\w+\.wav$/.test(f))
      .map((f) => ({ f: path.join(dir, f), at: fs.statSync(path.join(dir, f)).mtimeMs }))
      .sort((a, b) => b.at - a.at)
      .slice(keep);
  for (const { f } of old)
    try {
      fs.rmSync(f, { force: true });
    } catch {
      /* Windows will not delete a file that is still playing. It goes next time. */
    }
}
const busy = new Map<string, Promise<string>>();
/** Narration, effects and ducked music, mastered to YouTube loudness. Returns the path of a WAV file. */
export function mixAudio(p: Project, report: Report): Promise<string> {
  const k = `${p.id}/${soundtrackKey(p)}`;
  if (!busy.has(k))
    busy.set(
      k,
      mix(p, report).finally(() => busy.delete(k)),
    );
  return busy.get(k)!;
}
async function mix(p: Project, report: Report): Promise<string> {
  const v = resolveVideo(p),
    key = soundtrackKey(p);
  const out = projectDir(p.id, 'audio', `mix-${key}.wav`);
  if (fs.existsSync(out)) return out;
  report({ stage: 'audio', message: 'Composing music and placing sound effects' });
  const n = Math.ceil(v.seconds * SR),
    bus = new Float32Array(n * 2),
    CR = 100,
    duck = new Float32Array(Math.ceil(v.seconds * CR) + 2);
  const put = (x: Float32Array, t: number, g: number, pan = 0, env?: Float32Array) => {
    const k = Math.round(t * SR),
      l = g * Math.min(1, 1 - pan),
      r = g * Math.min(1, 1 + pan);
    for (let i = Math.max(0, -k); i < x.length && k + i < n; i++) {
      const q = x[i] * (env ? env[Math.floor(((k + i) / SR) * CR)] : 1);
      bus[(k + i) * 2] += q * l;
      bus[(k + i) * 2 + 1] += q * r;
    }
  };
  for (const [i, R] of v.scenes.entries()) {
    const at = v.starts[i] / p.settings.fps,
      take = p.voices[R.scene.id];
    if (take?.file) put(await decode(projectDir(p.id, take.file)), at + R.lead, 1);
    for (const w of R.words)
      for (let q = Math.floor((at + w.s - 0.12) * CR); q < (at + w.e + 0.22) * CR; q++)
        if (q >= 0 && q < duck.length) duck[q] = 1;
    if (p.settings.audio.sfx > 0)
      for (const c of planSounds(R)) {
        const under = duck[Math.floor((at + c.t) * CR)] ? 0.7 : 1;
        put(await effect(c.sound), at + c.t, c.volume * p.settings.audio.sfx * 0.4 * under, Math.sin(c.t * 7) * 0.25);
      }
  }
  const vol = p.settings.audio.music;
  if (vol > 0) {
    let e = 1;
    for (let i = 0; i < duck.length; i++) {
      const goal = duck[i] ? 0.34 : 1;
      e += (goal - e) * (goal < e ? 0.16 : 0.035);
      duck[i] = e * vol * 0.5;
    }
    const file = await musicFile(p, v.seconds);
    if (file) {
      const x = await decode(file, SR, 2),
        len = x.length / 2;
      if (len)
        for (let i = 0; i < n; i++) {
          const g = duck[Math.floor((i / SR) * CR)] * 0.8 * Math.min(1, (n - i) / SR / 2),
            j = (i % len) * 2;
          bus[i * 2] += x[j] * g;
          bus[i * 2 + 1] += x[j + 1] * g;
        }
    } else
      compose(
        p.settings.audio.mood,
        v.seconds,
        (t) => {
          let k = 0;
          while (k + 1 < v.starts.length && v.starts[k + 1] / p.settings.fps <= t) k++;
          return ENERGY[p.scenes[k].purpose] ?? 0.6;
        },
        (x, t, g, pan) => put(x, t, g, pan, duck),
        1 + (p.id.length % 17),
      );
  }
  const raw = out.replace('.wav', `.${process.pid}.raw.wav`),
    done = out.replace('.wav', `.${process.pid}.done.wav`);
  for (let i = 0; i < bus.length; i++) bus[i] = Math.tanh(bus[i] * 1.05);
  await writeWav(raw, bus, SR, 2);
  report({ stage: 'audio', message: 'Mastering to -14 LUFS' });
  const m = await loudness(raw);
  if (Number.isFinite(m.i) && m.i > -60)
    await ffmpeg([
      '-i',
      raw,
      '-af',
      `loudnorm=I=-14:TP=-1.5:LRA=11:measured_I=${m.i}:measured_TP=${m.tp}:measured_LRA=${m.lra}:measured_thresh=${m.thresh}:offset=${m.offset}:linear=true,${LIMIT}`,
      '-ar',
      String(SR),
      done,
    ]);
  else fs.copyFileSync(raw, done);
  fs.rmSync(raw);
  moveFile(done, out);
  dropOldMixes(p);
  return out;
}
/** Compressing to AAC lifts peaks by about a decibel, so they are held lower here to stay clean in the MP4. */
const LIMIT = 'alimiter=limit=-2.5dB:level=disabled:attack=5:release=60';
export async function loudness(file: string) {
  const { execFile } = await import('node:child_process');
  const err = await new Promise<string>((res, rej) =>
    execFile(
      tool('ffmpeg'),
      [
        '-hide_banner',
        '-nostdin',
        '-i',
        file,
        '-vn',
        '-af',
        'loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json',
        '-f',
        'null',
        '-',
      ],
      { maxBuffer: 1 << 24 },
      (e, _o, s) => (e ? rej(e) : res(s)),
    ),
  );
  const j = JSON.parse(err.slice(err.lastIndexOf('{'), err.lastIndexOf('}') + 1));
  return {
    i: Number(j.input_i),
    tp: Number(j.input_tp),
    lra: Number(j.input_lra),
    thresh: Number(j.input_thresh),
    offset: Number(j.target_offset),
  };
}
