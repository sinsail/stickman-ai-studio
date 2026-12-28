/** First-run setup: what is installed, what is missing, and installing the parts the studio can install itself. */
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { config } from '../core/config';
import { Cancelled, checkCancelled, jobContext } from '../core/job';
import { findCommand, moveFile, stopTree, unpack } from '../core/platform';
import type { Report } from '../core/progress';
import { findBrowser } from '../render/browser';
import { ask, brain } from '../scriptwriter/llm';
import { ACTOR, actorMark, actorPath, actorPython, actorRequirements, hasActor } from '../voiceover/actor';
import { checkElevenKey } from '../voiceover/elevenlabs';
import { CLONE, clonePath, hasClone } from '../voiceover/clone';
import { hasModel, type ModelName, MODELS, NEPALI_MODELS } from '../voiceover/local';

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
export const installModels = (report: Report) => install(MODELS, report);
/** Voices and word timing for videos in Nepali. */
export const installNepali = (report: Report) => install(NEPALI_MODELS, report);
async function install(
  models: Partial<Record<ModelName, { what: string; size: string; url: string }>>,
  report: Report,
) {
  fs.mkdirSync(config.models, { recursive: true });
  for (const name of Object.keys(models) as ModelName[]) {
    const { what, size, url } = models[name]!;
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

/** uv fetches Python and the exact packages into the models folder, so nothing is installed on the computer itself. */
const UV = {
  version: '0.14.0',
  builds: {
    'win32-x64': ['x86_64-pc-windows-msvc.zip', '4599e5fcab7f4eb1c1524c2ead0a95f825971b5d32015cdc22477193b4b7e27f'],
    'darwin-arm64': ['aarch64-apple-darwin.tar.gz', '9f29a3f22aff771cb5695eb5e3f77e359177e6d09ea0278b0aa3928ec6b63fb1'],
    'linux-x64': [
      'x86_64-unknown-linux-gnu.tar.gz',
      '5ef099434875a9c9178db4c6d058b829f9b0619aaf9258ee38dec848acc216b9',
    ],
    'linux-arm64': [
      'aarch64-unknown-linux-gnu.tar.gz',
      '8c02faed8eca1fba99194a9ee56c4795ff78d894bb28559cc2898257d7a88fef',
    ],
  } as Record<string, [string, string] | undefined>,
};
async function installUv(): Promise<string> {
  const build = UV.builds[`${process.platform}-${process.arch}`],
    dir = actorPath('uv'),
    exe = path.join(dir, process.platform === 'win32' ? 'uv.exe' : 'uv');
  if (!build) throw new Error('The lifelike voices do not run on this type of computer. The other free voices do.');
  if (fs.existsSync(exe)) return exe;
  fs.mkdirSync(dir, { recursive: true });
  const [name, sum] = build,
    archive = path.join(dir, name);
  await download(`https://github.com/astral-sh/uv/releases/download/${UV.version}/uv-${name}`, archive, () => {});
  try {
    if (createHash('sha256').update(fs.readFileSync(archive)).digest('hex') !== sum)
      throw new Error('A download was damaged. Try again.');
    // Windows puts the program at the top of its archive, the others put it in a folder.
    const args = ['-xf', name, ...(name.endsWith('.zip') ? [] : ['--strip-components=1'])],
      // Git for Windows brings a tar that cannot read zip files, so use the one that belongs to Windows.
      tar =
        process.platform === 'win32'
          ? path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe')
          : 'tar';
    await runTool(tar, args, dir);
  } finally {
    fs.rmSync(archive, { force: true });
  }
  return exe;
}
function runTool(file: string, args: string[], cwd: string, env: NodeJS.ProcessEnv = {}): Promise<void> {
  const { signal } = jobContext();
  checkCancelled();
  return new Promise((done, fail) => {
    const c = spawn(file, args, { cwd, windowsHide: true, env: { ...process.env, ...env } }),
      halt = () => stopTree(c);
    let said = '';
    signal?.addEventListener('abort', halt, { once: true });
    c.stdout.resume();
    c.stderr.on('data', (d) => (said = (said + d).slice(-1500)));
    c.on('error', fail);
    c.on('close', (code) => {
      signal?.removeEventListener('abort', halt);
      if (signal?.aborted) fail(new Cancelled());
      else if (code) fail(new Error(`Installing the lifelike voices failed: ${said.trim() || `error ${code}`}`));
      else done();
    });
  });
}
/** Download the lifelike narrators. Safe to run again: whatever was finished is kept. */
export async function installActor(report: Report) {
  if (hasActor()) return report({ stage: 'setup', level: 'done', message: 'Lifelike voices already installed' });
  fs.mkdirSync(actorPath('model', 'speech_tokenizer'), { recursive: true });
  const free = fs.statfsSync(actorPath()),
    space = (free.bavail * free.bsize) / 1e9;
  if (space < 9 && !fs.existsSync(actorPath('model', 'model.safetensors')))
    throw new Error(
      `The lifelike voices need about 9 GB of free disk space while installing. You have ${space.toFixed(0)} GB.`,
    );
  if (!fs.existsSync(actorMark())) {
    report({ stage: 'setup', message: 'Installing what the lifelike voices need, this can take several minutes' });
    const uv = await installUv(),
      env = {
        UV_CACHE_DIR: actorPath('cache'),
        UV_PYTHON_INSTALL_DIR: actorPath('runtime'),
        UV_NO_CONFIG: '1',
        VIRTUAL_ENV: undefined,
      };
    await runTool(
      uv,
      ['venv', '--clear', '--managed-python', '--python', '3.12', actorPath('python')],
      actorPath(),
      env,
    );
    await runTool(
      uv,
      ['pip', 'install', '--no-deps', '--python', actorPython(), '--torch-backend', 'cpu', '-r', actorRequirements],
      actorPath(),
      env,
    );
    fs.rmSync(actorPath('cache'), { recursive: true, force: true });
    fs.writeFileSync(actorMark(), `${UV.version}\n`);
  }
  const message = `Downloading the lifelike voices (${ACTOR.size})`,
    big: Record<string, [number, number]> = {
      'speech_tokenizer/model.safetensors': [0, 0.15],
      'model.safetensors': [0.15, 0.85],
    };
  for (const f of ACTOR.files) {
    if (fs.existsSync(actorPath('model', f))) continue;
    checkCancelled();
    await download(`${ACTOR.url}/${f}`, actorPath('model', f), (k) => {
      if (big[f]) report({ stage: 'setup', message, percent: big[f][0] + k * big[f][1] });
    });
  }
  report({ stage: 'setup', level: 'done', message: 'Lifelike voices installed' });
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
