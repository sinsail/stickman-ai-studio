/** Raw takes of the slow voices. Changing the pace, resuming after a stop or saying a line twice never speaks it again. */
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../core/config';
import { moveFile } from '../core/platform';
import { hash } from '../core/store';

const dir = () => path.join(config.cache, 'voices', 'lines');
export const takeFile = (key: unknown) => path.join(dir(), `${hash(key)}.f32`);
export function readTake(file: string): Float32Array {
  const b = fs.readFileSync(file);
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
}
export function keepTake(file: string, pcm: Float32Array) {
  fs.mkdirSync(dir(), { recursive: true });
  const part = `${file}.${process.pid}.part`;
  fs.writeFileSync(part, Buffer.from(pcm.buffer, pcm.byteOffset, pcm.byteLength));
  moveFile(part, file);
}
/** Finished takes are kept for a month, and leftovers of stopped work for a day. */
export function tidyTakes(now = Date.now()) {
  if (!fs.existsSync(dir())) return;
  for (const f of fs.readdirSync(dir())) {
    const file = path.join(dir(), f),
      days = (now - (fs.statSync(file, { throwIfNoEntry: false })?.mtimeMs ?? now)) / 864e5;
    if (days > (f.endsWith('.f32') ? 30 : 1)) fs.rmSync(file, { force: true });
  }
}
