import fs from 'node:fs';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
export const SR = 48000;
const run = promisify(execFile);
export const ffmpeg = (args: string[]) => run('ffmpeg', ['-hide_banner', '-nostdin', '-y', '-loglevel', 'error', ...args], { maxBuffer: 1 << 26 });

/** Decode anything FFmpeg understands to mono (or interleaved stereo) float PCM. */
export function decode(file: string, rate = SR, channels = 1): Promise<Float32Array> {
  return new Promise((res, rej) => {
    const c = spawn('ffmpeg', ['-hide_banner', '-nostdin', '-loglevel', 'error', '-i', file, '-vn', '-ac', String(channels), '-ar', String(rate), '-f', 'f32le', '-']);
    const parts: Buffer[] = []; let err = '';
    c.stdout.on('data', (d) => parts.push(d)); c.stderr.on('data', (d) => (err += d)); c.on('error', rej);
    c.on('close', (code) => { if (code) return rej(new Error(`FFmpeg could not read ${path.basename(file)}: ${err.trim()}`)); const b = Buffer.concat(parts); res(new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength - (b.byteLength % 4)))); });
  });
}
export async function writeWav(file: string, pcm: Float32Array, rate = SR, channels = 1) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const head = Buffer.alloc(44), bytes = pcm.length * 2;
  head.write('RIFF', 0); head.writeUInt32LE(36 + bytes, 4); head.write('WAVEfmt ', 8); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(channels, 22);
  head.writeUInt32LE(rate, 24); head.writeUInt32LE(rate * channels * 2, 28); head.writeUInt16LE(channels * 2, 32); head.writeUInt16LE(16, 34); head.write('data', 36); head.writeUInt32LE(bytes, 40);
  const fd = await fs.promises.open(file, 'w');
  await fd.write(head);
  for (let i = 0; i < pcm.length; i += 1 << 20) {
    const n = Math.min(1 << 20, pcm.length - i), s = new Int16Array(n);
    for (let j = 0; j < n; j++) s[j] = Math.max(-1, Math.min(1, pcm[i + j])) * 32767;
    await fd.write(Buffer.from(s.buffer));
  }
  await fd.close();
}
export function resample(x: Float32Array, from: number, to: number): Float32Array {
  if (from === to) return x;
  const n = Math.floor((x.length * to) / from), out = new Float32Array(n), r = from / to;
  for (let i = 0; i < n; i++) { const p = i * r, k = Math.floor(p), f = p - k, a = x[k - 1] ?? x[k], b = x[k], c = x[k + 1] ?? b, d = x[k + 2] ?? c; out[i] = b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a))); }
  return out;
}
/** First and last audible sample. */
export function bounds(x: Float32Array, rate: number, db = -44): [number, number] {
  const w = Math.floor(rate * 0.01), th = 10 ** (db / 20); let a = 0, b = x.length;
  const rms = (i: number) => { let s = 0; for (let j = i; j < Math.min(x.length, i + w); j++) s += x[j] * x[j]; return Math.sqrt(s / w); };
  while (a < x.length && rms(a) < th) a += w;
  while (b > a && rms(Math.max(0, b - w)) < th) b -= w;
  return a >= b ? [0, x.length] : [a, b];
}
export const rmsOf = (x: Float32Array) => { let s = 0; for (let i = 0; i < x.length; i++) s += x[i] * x[i]; return Math.sqrt(s / Math.max(1, x.length)); };
/** Change the speed and keep the pitch. */
export function stretch(x: Float32Array, speed: number, rate = SR): Promise<Float32Array> {
  if (Math.abs(speed - 1) < 0.005) return Promise.resolve(x);
  return new Promise((res, rej) => {
    const c = spawn('ffmpeg', ['-hide_banner', '-nostdin', '-loglevel', 'error', '-f', 'f32le', '-ar', String(rate), '-ac', '1', '-i', 'pipe:0', '-af', `atempo=${Math.min(2, Math.max(0.5, speed)).toFixed(4)}`, '-f', 'f32le', 'pipe:1']);
    const parts: Buffer[] = []; let err = '';
    c.stdout.on('data', (d) => parts.push(d)); c.stderr.on('data', (d) => (err += d)); c.on('error', rej); c.stdin.on('error', () => { /* reported by close */ });
    c.on('close', (code) => { if (code) return rej(new Error(`FFmpeg could not change the speed: ${err.trim()}`)); const b = Buffer.concat(parts); res(new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength - (b.byteLength % 4)))); });
    c.stdin.end(Buffer.from(x.buffer, x.byteOffset, x.byteLength));
  });
}
