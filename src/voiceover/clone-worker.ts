/**
 * Speaks text in a copied voice with Chatterbox Turbo (Resemble AI, MIT licence). It runs as its own process:
 * the other speech models bring their own version of the same engine, and two versions cannot share one process.
 */
import fs from 'node:fs';
import path from 'node:path';
import * as ort from 'onnxruntime-node';
import { Tokenizer } from '@huggingface/tokenizers';

export interface SpeakRequest {
  id: number;
  dir: string;
  /** The person's voice: mono float samples at 24 kHz. */
  voice: string;
  text: string;
  seed: number;
}
export type SpeakReply = { id: number; pcm: Float32Array } | { id: number; error: string };

const START = 6561,
  STOP = 6562,
  SILENCE = 4299,
  MAX_TOKENS = 1000;
const HEADS = 16,
  HEAD_SIZE = 64;
// The settings Resemble AI ships with this model.
const TEMPERATURE = 0.8,
  TOP_K = 1000,
  TOP_P = 0.95,
  REPEAT = 1.2;

const ints = (a: ArrayLike<number>, dims: number[]) =>
  new ort.Tensor('int64', BigInt64Array.from(Array.from(a), BigInt), dims);
function random(seed: number) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let x = Math.imul(s ^ (s >>> 15), 1 | s);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}
async function load(dir: string) {
  const json = (f: string) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  const open = (name: string) =>
    ort.InferenceSession.create(path.join(dir, `${name}_q4.onnx`), {
      logSeverityLevel: 3,
      intraOpNumThreads: Number(process.env.T ?? 0),
    });
  return {
    tokenizer: new Tokenizer(json('tokenizer.json'), json('tokenizer_config.json')),
    listener: await open('speech_encoder'),
    embed: await open('embed_tokens'),
    model: await open('language_model'),
    decoder: await open('conditional_decoder'),
  };
}
type Engine = Awaited<ReturnType<typeof load>>;
let engine: Promise<Engine> | undefined;
let heard: { key: string; tensors: ort.Tensor[] } | undefined;

async function hearVoice(e: Engine, file: string) {
  const key = `${file}:${fs.statSync(file).mtimeMs}`;
  if (heard?.key !== key) {
    const b = fs.readFileSync(file),
      pcm = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)),
      out = await e.listener.run({ audio_values: new ort.Tensor('float32', pcm, [1, pcm.length]) });
    heard = { key, tensors: e.listener.outputNames.map((n) => out[n]) };
  }
  return heard.tensors;
}
/** Pick the next sound: usually the likeliest, sometimes a near one, so speech keeps a natural melody. */
function choose(scores: Float32Array, used: Set<number>, rnd: () => number) {
  const s = Float32Array.from(scores);
  for (const t of used) s[t] = s[t] < 0 ? s[t] * REPEAT : s[t] / REPEAT;
  const order = [...s.keys()].sort((a, b) => s[b] - s[a]).slice(0, TOP_K),
    p = order.map((k) => Math.exp((s[k] - s[order[0]]) / TEMPERATURE)),
    total = p.reduce((a, b) => a + b, 0);
  let sum = 0,
    n = 0;
  while (n < p.length && sum < TOP_P * total) sum += p[n++];
  let r = rnd() * sum,
    k = 0;
  while (k < n - 1 && (r -= p[k]) > 0) k++;
  return order[k];
}
async function speak(q: SpeakRequest): Promise<Float32Array> {
  const e = await (engine ??= load(q.dir)),
    [voice, prompt, speaker, features] = await hearVoice(e, q.voice),
    embed = async (ids: number[]) =>
      (await e.embed.run({ input_ids: ints(ids, [1, ids.length]) }))[e.embed.outputNames[0]];
  const rnd = random(q.seed),
    text = await embed(e.tokenizer.encode(q.text).ids),
    start = new Float32Array(voice.size + text.size);
  start.set(voice.data as Float32Array);
  start.set(text.data as Float32Array, voice.size);
  let length = voice.dims[1] + text.dims[1],
    input: ort.Tensor = new ort.Tensor('float32', start, [1, length, text.dims[2]]),
    at = Array.from({ length }, (_, i) => i);
  const pastNames = e.model.inputNames.filter((n) => n.startsWith('past')),
    past: Record<string, ort.Tensor> = {};
  for (const n of pastNames) past[n] = new ort.Tensor('float32', new Float32Array(0), [1, HEADS, 0, HEAD_SIZE]);
  const said: number[] = [],
    used = new Set([START]);
  while (said.length < MAX_TOKENS) {
    const out = await e.model.run({
      inputs_embeds: input,
      attention_mask: ints(Array(length).fill(1), [1, length]),
      position_ids: ints(at, [1, at.length]),
      ...past,
    });
    const all = out[e.model.outputNames[0]],
      next = choose((all.data as Float32Array).subarray(all.size - all.dims[2]), used, rnd);
    if (next === STOP) break;
    said.push(next);
    used.add(next);
    pastNames.forEach((n, i) => (past[n] = out[e.model.outputNames[i + 1]]));
    input = await embed([next]);
    at = [length++];
  }
  const sounds = [
    ...Array.from(prompt.data as BigInt64Array, Number),
    ...said.filter((t) => t < START),
    SILENCE,
    SILENCE,
    SILENCE,
  ];
  const wave = await e.decoder.run({
    speech_tokens: ints(sounds, [1, sounds.length]),
    speaker_embeddings: speaker,
    speaker_features: features,
  });
  return Float32Array.from(wave[e.decoder.outputNames[0]].data as Float32Array);
}

let queue = Promise.resolve();
process.on('message', (q: SpeakRequest) => {
  queue = queue.then(async () => {
    let reply: SpeakReply;
    try {
      reply = { id: q.id, pcm: await speak(q) };
    } catch (e) {
      reply = { id: q.id, error: (e as Error).message };
    }
    process.send?.(reply);
  });
});
process.on('disconnect', () => process.exit());
