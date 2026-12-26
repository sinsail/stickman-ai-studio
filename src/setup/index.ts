/** First-run setup: what is installed, what is missing, and installing the parts the studio can install itself. */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { config } from '../core/config';
import { Cancelled, checkCancelled, jobContext } from '../core/job';
import { findCommand, moveFile, unpack } from '../core/platform';
import type { Report } from '../core/progress';
import { findBrowser } from '../render/browser';
import { ask, brain } from '../scriptwriter/llm';
import { checkElevenKey } from '../voiceover/elevenlabs';
import { CLONE, clonePath, hasClone } from '../voiceover/clone';
import { hasModel, MODELS } from '../voiceover/local';

export interface Check {
  id: 'node' | 'ffmpeg' | 'writing' | 'voice' | 'timing' | 'transcript' | 'browser' | 'cloud-audio';
  name: string;
  state: 'ok' | 'missing' | 'optional';
  detail: string;
}
const runs = (tool: string) =>
  spawnSync(findCommand(tool).file, ['-version'], { stdio: 'ignore', windowsHide: true }).status === 0;
const installFfmpeg: Record<string, string> = {
  win32: 'winget install Gyan.FFmpeg',
  darwin: 'brew install ffmpeg',
  linux: 'sudo apt install ffmpeg',
};

export function checks(): Check[] {
  const ffmpeg = runs('ffmpeg') && runs('ffprobe'),
    writer = brain(),
    cloudVoice = Boolean(config.elevenlabs.key),
    cloudAudio = cloudVoice && process.env.STUDIO_AUDIO === 'elevenlabs';
  return [
    {
      id: 'node',
      name: 'Node',
      state: Number(process.versions.node.split('.')[0]) >= 20 ? 'ok' : 'missing',
      detail: process.version,
    },
    {
      id: 'ffmpeg',
      name: 'FFmpeg',
      state: ffmpeg ? 'ok' : 'missing',
      detail: ffmpeg ? 'found' : `install it with: ${installFfmpeg[process.platform] ?? installFfmpeg.linux}`,
    },
    {
      id: 'writing',
      name: 'Writing',
      state: writer === 'offline' ? 'missing' : 'ok',
      detail: {
        anthropic: `Claude API, ${config.llm.model}`,
        'claude-code': 'Claude Code',
        offline: 'install Claude Code or add a Claude API key',
      }[writer],
    },
    {
      id: 'voice',
      name: 'Voice',
      state: cloudVoice || hasModel('kokoro') ? 'ok' : 'missing',
      detail: cloudVoice
        ? 'ElevenLabs'
        : hasModel('kokoro')
          ? 'free voices on this computer'
          : 'no voice, so videos would be silent',
    },
    {
      id: 'timing',
      name: 'Word timing',
      state: hasModel('align') ? 'ok' : 'missing',
      detail: hasModel('align') ? 'installed' : 'needed for exact captions and your own recordings',
    },
    {
      id: 'transcript',
      name: 'Transcript check',
      state: hasModel('whisper') ? 'ok' : 'optional',
      detail: hasModel('whisper') ? 'Whisper installed' : 'listens to the finished narration for mistakes',
    },
    {
      id: 'browser',
      name: 'Drawing engine',
      state: 'ok',
      detail: findBrowser() ? 'found' : 'downloads itself on the first render',
    },
    {
      id: 'cloud-audio',
      name: 'Cloud music and effects',
      state: cloudAudio ? 'ok' : 'optional',
      detail: cloudAudio ? 'ElevenLabs' : 'built-in music and effects in use',
    },
  ];
}

async function download(url: string, file: string, onProgress: (k: number) => void) {
  const { signal } = jobContext(),
    part = `${file}.part`;
  try {
    const r = await fetch(url, { signal }).catch((e: Error) => {
      if (signal?.aborted) throw new Cancelled();
      throw new Error(`Could not reach ${new URL(url).host}: ${(e.cause as Error)?.message ?? e.message}`);
    });
    if (!r.ok || !r.body) throw new Error(`${new URL(url).host} answered ${r.status}. Try again in a few minutes.`);
    const total = Number(r.headers.get('content-length')) || 0;
    let got = 0;
    const meter = new Transform({
      transform(chunk: Buffer, _encoding, next) {
        got += chunk.length;
        if (total) onProgress(got / total);
        next(null, chunk);
      },
    });
    await pipeline(Readable.fromWeb(r.body as never), meter, fs.createWriteStream(part), { signal });
    if (total && got !== total) throw new Error('The download was cut off. Try again.');
    moveFile(part, file);
  } catch (e) {
    fs.rmSync(part, { force: true });
    throw signal?.aborted ? new Cancelled() : e;
  }
}
/** Download the speech models that are missing. Safe to run again after a failure. */
export async function installModels(report: Report) {
  fs.mkdirSync(config.models, { recursive: true });
  for (const name of Object.keys(MODELS) as (keyof typeof MODELS)[]) {
    const { what, size, url } = MODELS[name];
    if (hasModel(name)) {
      report({ stage: 'setup', level: 'done', message: `${what} already installed` });
      continue;
    }
    checkCancelled();
    const archive = path.join(config.models, `${name}.tar.bz2`),
      message = `Downloading ${what} (${size})`;
    report({ stage: 'setup', message, percent: 0 });
    await download(url, archive, (percent) => report({ stage: 'setup', message, percent }));
    report({ stage: 'setup', message: `Unpacking ${what}, this can take a few minutes` });
    try {
      await unpack(archive, config.models);
    } finally {
      fs.rmSync(archive, { force: true });
    }
    if (!hasModel(name)) throw new Error(`The ${what} download is incomplete. Run setup again.`);
    report({ stage: 'setup', level: 'done', message: `${what} installed` });
  }
}

/** Download voice copying. It is large, so it is only installed when the creator makes a copy of their voice. */
export async function installClone(report: Report) {
  if (hasClone()) return;
  fs.mkdirSync(clonePath(), { recursive: true });
  const message = `Downloading ${CLONE.what} (${CLONE.size})`,
    /** Most of the download is in the four large files, so progress follows those. */
    big = CLONE.files.filter((f) => f.endsWith('_data'));
  for (const f of CLONE.files) {
    if (fs.existsSync(clonePath(f))) continue;
    checkCancelled();
    const i = big.indexOf(f);
    await download(`${CLONE.url}/${f}`, clonePath(f), (k) => {
      if (i >= 0) report({ stage: 'setup', message, percent: (i + k) / big.length });
    });
  }
  report({ stage: 'setup', level: 'done', message: `${CLONE.what} installed` });
}

/** Ask Claude for one word, so "connected" means it really answered. */
export async function testWriting(): Promise<string> {
  if (brain() === 'offline') throw new Error('Claude is not connected yet.');
  const reply = await ask({
    system: 'You answer with a single word.',
    prompt: 'Reply with the word OK.',
    effort: 'low',
  });
  if (!/ok/i.test(reply)) throw new Error('Claude answered, but not as expected. Try again.');
  return brain() === 'anthropic' ? 'The Claude API answered.' : 'Claude Code answered.';
}
export async function testVoice(): Promise<string> {
  if (!config.elevenlabs.key) throw new Error('Add an ElevenLabs key first.');
  await checkElevenKey();
  return 'ElevenLabs accepted the key.';
}
