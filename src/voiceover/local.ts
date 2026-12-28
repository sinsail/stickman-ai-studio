/** Local speech models: Kokoro for speech, a CTC recogniser for word times, Whisper for checking what was actually said. */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { config } from '../core/config';

export const MODELS = {
  kokoro: {
    dir: 'kokoro-en-v0_19',
    need: 'model.onnx',
    url: 'https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kokoro-en-v0_19.tar.bz2',
    size: '320 MB',
    what: 'narration voices',
  },
  align: {
    dir: 'sherpa-onnx-nemo-ctc-en-conformer-small',
    need: 'model.onnx',
    url: 'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-nemo-ctc-en-conformer-small.tar.bz2',
    size: '76 MB',
    what: 'word timing',
  },
  whisper: {
    dir: 'sherpa-onnx-whisper-base.en',
    need: 'base.en-encoder.int8.onnx',
    url: 'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-whisper-base.en.tar.bz2',
    size: '209 MB',
    what: 'transcript check',
  },
} as const;
/** Only needed for videos in Nepali, so it is a download of its own. */
export const NEPALI_MODELS = {
  nepali: {
    dir: 'vits-piper-ne_NP-google-medium',
    need: 'ne_NP-google-medium.onnx',
    url: 'https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-ne_NP-google-medium.tar.bz2',
    size: '67 MB',
    what: 'Nepali voices',
  },
  nepaliMan: {
    dir: 'vits-piper-ne_NP-chitwan-medium',
    need: 'ne_NP-chitwan-medium.onnx',
    url: 'https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-ne_NP-chitwan-medium.tar.bz2',
    size: '67 MB',
    what: 'the Nepali male voice',
  },
  nepaliEar: {
    dir: 'sherpa-onnx-omnilingual-asr-1600-languages-300M-ctc-int8-2025-11-12',
    need: 'model.int8.onnx',
    url: 'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-omnilingual-asr-1600-languages-300M-ctc-int8-2025-11-12.tar.bz2',
    size: '293 MB',
    what: 'Nepali word timing',
  },
} as const;
const ALL = { ...MODELS, ...NEPALI_MODELS };
export type ModelName = keyof typeof ALL;
export const modelPath = (m: ModelName, f = '') => path.join(config.models, ALL[m].dir, f);
export const hasModel = (m: ModelName) => fs.existsSync(modelPath(m, ALL[m].need));
export const hasNepali = () => (Object.keys(NEPALI_MODELS) as ModelName[]).every(hasModel);

const require = createRequire(import.meta.url);
/* eslint-disable @typescript-eslint/no-explicit-any */
let lib: any;
const sherpa = () => (lib ??= require('sherpa-onnx-node'));
const threads = Math.max(1, Math.min(6, (await import('node:os')).cpus().length));
let tts: any, ctc: any, whisper: any;

export async function kokoro(text: string, sid: number, speed: number): Promise<{ pcm: Float32Array; rate: number }> {
  tts ??= new (sherpa().OfflineTts)({
    model: {
      kokoro: {
        model: modelPath('kokoro', 'model.onnx'),
        voices: modelPath('kokoro', 'voices.bin'),
        tokens: modelPath('kokoro', 'tokens.txt'),
        dataDir: modelPath('kokoro', 'espeak-ng-data'),
        lengthScale: 1,
      },
      numThreads: threads,
      provider: 'cpu',
      debug: false,
    },
    maxNumSentences: 1,
  });
  const a = tts.generateAsync
    ? await tts.generateAsync({ text, sid, speed, enableExternalBuffer: false })
    : tts.generate({ text, sid, speed, enableExternalBuffer: false });
  return { pcm: a.samples, rate: a.sampleRate };
}
const piper: any = {};
/** One of the free Nepali voices. */
export async function nepali(
  text: string,
  model: 'nepali' | 'nepaliMan',
  sid: number,
  speed: number,
): Promise<{ pcm: Float32Array; rate: number }> {
  piper[model] ??= new (sherpa().OfflineTts)({
    model: {
      vits: {
        model: modelPath(model, NEPALI_MODELS[model].need),
        tokens: modelPath(model, 'tokens.txt'),
        dataDir: modelPath(model, 'espeak-ng-data'),
      },
      numThreads: threads,
      provider: 'cpu',
      debug: false,
    },
    maxNumSentences: 1,
  });
  const a = await piper[model].generateAsync({ text, sid, speed, enableExternalBuffer: false });
  return { pcm: a.samples, rate: a.sampleRate };
}
let ear: any;
/** Hears Nepali, letter by letter, with the time of each. */
export async function hearNepali(pcm: Float32Array, rate: number): Promise<HeardWord[]> {
  ear ??= new (sherpa().OfflineRecognizer)({
    featConfig: { sampleRate: 16000, featureDim: 80 },
    modelConfig: {
      omnilingual: { model: modelPath('nepaliEar', 'model.int8.onnx') },
      tokens: modelPath('nepaliEar', 'tokens.txt'),
      numThreads: threads,
      provider: 'cpu',
      debug: 0,
    },
  });
  const st = ear.createStream();
  st.acceptWaveform({ samples: pcm, sampleRate: rate });
  if (ear.decodeAsync) await ear.decodeAsync(st);
  else ear.decode(st);
  const r = ear.getResult(st) as { tokens: string[]; timestamps: number[] },
    out: HeardWord[] = [];
  let fresh = true;
  r.tokens.forEach((c, i) => {
    const t = r.timestamps[i];
    if (!c.trim()) fresh = true;
    else if (fresh) {
      out.push({ w: c, s: t, e: t + 0.12 });
      fresh = false;
    } else {
      const w = out.at(-1)!;
      w.w += c;
      w.e = t + 0.12;
    }
  });
  return out;
}
export interface HeardWord {
  w: string;
  s: number;
  e: number;
}
export async function hear(pcm: Float32Array, rate: number): Promise<HeardWord[]> {
  ctc ??= new (sherpa().OfflineRecognizer)({
    featConfig: { sampleRate: 16000, featureDim: 80 },
    modelConfig: {
      nemoCtc: { model: modelPath('align', 'model.onnx') },
      tokens: modelPath('align', 'tokens.txt'),
      numThreads: threads,
      provider: 'cpu',
      debug: 0,
    },
  });
  const st = ctc.createStream();
  st.acceptWaveform({ samples: pcm, sampleRate: rate });
  if (ctc.decodeAsync) await ctc.decodeAsync(st);
  else ctc.decode(st);
  const r = ctc.getResult(st) as { tokens: string[]; timestamps: number[] },
    out: HeardWord[] = [];
  r.tokens.forEach((tok, i) => {
    const t = r.timestamps[i],
      clean = tok.replace(/▁/g, ' ');
    if (clean.startsWith(' ') || !out.length) out.push({ w: clean.trim(), s: t, e: t + 0.16 });
    else {
      const w = out.at(-1)!;
      w.w += clean;
      w.e = t + 0.14;
    }
  });
  return out;
}
export async function transcribe(pcm: Float32Array, rate: number): Promise<string> {
  whisper ??= new (sherpa().OfflineRecognizer)({
    featConfig: { sampleRate: 16000, featureDim: 80 },
    modelConfig: {
      whisper: {
        encoder: modelPath('whisper', 'base.en-encoder.int8.onnx'),
        decoder: modelPath('whisper', 'base.en-decoder.int8.onnx'),
        language: 'en',
        task: 'transcribe',
        tailPaddings: -1,
      },
      tokens: modelPath('whisper', 'base.en-tokens.txt'),
      numThreads: threads,
      provider: 'cpu',
      debug: 0,
    },
  });
  const st = whisper.createStream();
  st.acceptWaveform({ samples: pcm.subarray(0, Math.floor(rate * 29.5)), sampleRate: rate });
  if (whisper.decodeAsync) await whisper.decodeAsync(st);
  else whisper.decode(st);
  return String(whisper.getResult(st).text).trim();
}
