import { tool } from '../core/platform';
import fs from 'node:fs';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
export const SR = 48000;
const run = promisify(execFile);
export const ffmpeg = (args: string[]) =>
  run(tool('ffmpeg'), ['-hide_banner', '-nostdin', '-y', '-loglevel', 'error', ...args], { maxBuffer: 1 << 26 });

/** Decode anything FFmpeg understands to mono (or interleaved stereo) float PCM. */
export function decode(file: string, rate = SR, channels = 1): Promise<Float32Array> {
  return new Promise((res, rej) => {
    const c = spawn(tool('ffmpeg'), [
      '-hide_banner',
      '-nostdin',
      '-loglevel',
      'error',
      '-i',
      file,
      '-vn',
      '-ac',
      String(channels),
      '-ar',
      String(rate),
      '-f',
      'f32le',
      '-',
    ]);
    const parts: Buffer[] = [];
    let err = '';
    c.stdout.on('data', (d) => parts.push(d));
    c.stderr.on('data', (d) => (err += d));
    c.on('error', rej);
    c.on('close', (code) => {
      if (code) return rej(new Error(`FFmpeg could not read ${path.basename(file)}: ${err.trim()}`));
      const b = Buffer.concat(parts);
      res(new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength - (b.byteLength % 4))));
    });
  });
}
export async function writeWav(file: string, pcm: Float32Array, rate = SR, channels = 1) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const head = Buffer.alloc(44),
    bytes = pcm.length * 2;
  head.write('RIFF', 0);
  head.writeUInt32LE(36 + bytes, 4);
  head.write('WAVEfmt ', 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(channels, 22);
  head.writeUInt32LE(rate, 24);
  head.writeUInt32LE(rate * channels * 2, 28);
  head.writeUInt16LE(channels * 2, 32);
  head.writeUInt16LE(16, 34);
  head.write('data', 36);
  head.writeUInt32LE(bytes, 40);
  const fd = await fs.promises.open(file, 'w');
  await fd.write(head);
  for (let i = 0; i < pcm.length; i += 1 << 20) {
    const n = Math.min(1 << 20, pcm.length - i),
      s = new Int16Array(n);
    for (let j = 0; j < n; j++) s[j] = Math.max(-1, Math.min(1, pcm[i + j])) * 32767;
    await fd.write(Buffer.from(s.buffer));
  }
  await fd.close();
}
export function resample(x: Float32Array, from: number, to: number): Float32Array {
  if (from === to) return x;
  const n = Math.floor((x.length * to) / from),
    out = new Float32Array(n),
    r = from / to;
  for (let i = 0; i < n; i++) {
    const p = i * r,
      k = Math.floor(p),
      f = p - k,
      a = x[k - 1] ?? x[k],
      b = x[k],
      c = x[k + 1] ?? b,
      d = x[k + 2] ?? c;
    out[i] = b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
  }
  return out;
}
/** First and last audible sample. */
export function bounds(x: Float32Array, rate: number, db = -44): [number, number] {
  const w = Math.floor(rate * 0.01),
    th = 10 ** (db / 20);
  let a = 0,
    b = x.length;
  const rms = (i: number) => {
    let s = 0;
    for (let j = i; j < Math.min(x.length, i + w); j++) s += x[j] * x[j];
    return Math.sqrt(s / w);
  };
  while (a < x.length && rms(a) < th) a += w;
  while (b > a && rms(Math.max(0, b - w)) < th) b -= w;
  return a >= b ? [0, x.length] : [a, b];
}
export const rmsOf = (x: Float32Array) => {
  let s = 0;
  for (let i = 0; i < x.length; i++) s += x[i] * x[i];
  return Math.sqrt(s / Math.max(1, x.length));
};
/** Shortens long silences inside speech, the way an editor trims a recording. The voice itself is not touched. */
export function trimPauses(pcm: Float32Array, rate: number, longest = 0.42): Float32Array {
  const W = Math.round(rate * 0.01),
    level = Array.from({ length: Math.ceil(pcm.length / W) }, (_, i) => rmsOf(pcm.subarray(i * W, (i + 1) * W))),
    quiet = Math.max(1e-4, Math.max(0, ...level) * 0.02),
    keep = Math.round((longest * rate) / W),
    fade = 2 * W,
    parts: Float32Array[] = [];
  let from = 0;
  for (let i = 0, start = -1; i <= level.length; i++) {
    if (i < level.length && level[i] < quiet) {
      if (start < 0) start = i;
      continue;
    }
    // Only between words: the silence before the first and after the last one is handled elsewhere.
    if (start > 0 && i < level.length && i - start > keep + 4) {
      const cut = (start + Math.ceil(keep * 0.6)) * W,
        on = (i - Math.floor(keep * 0.4)) * W,
        head = pcm.slice(from, cut);
      // The end of what stays melts into what follows, so the cut is not heard as a click.
      for (let k = 0; k < fade; k++)
        head[head.length - fade + k] = (head[head.length - fade + k] * (fade - k) + pcm[on - fade + k] * k) / fade;
      parts.push(head);
      from = on;
    }
    start = -1;
  }
  parts.push(pcm.slice(from));
  const out = new Float32Array(parts.reduce((n, x) => n + x.length, 0));
  let o = 0;
  for (const x of parts) {
    out.set(x, o);
    o += x.length;
  }
  return out;
}
