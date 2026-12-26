/** The few places where Windows, macOS and Linux differ. */
import { execFile, execFileSync, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';

/** Windows refuses to replace a file while another program (a player, a virus scanner) has it open, usually only for a moment. */
export function moveFile(from: string, to: string) {
  for (let i = 0; ; i++) {
    try {
      return fs.renameSync(from, to);
    } catch (e) {
      if (
        !['EPERM', 'EACCES', 'EBUSY'].includes((e as NodeJS.ErrnoException).code ?? '') ||
        process.platform !== 'win32'
      )
        throw e;
      if (i >= 20)
        throw new Error(
          `Could not replace ${path.basename(to)} because another program has it open. Close any video player showing it and try again.`,
        );
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
    }
  }
}

export interface Command {
  file: string;
  shell: boolean;
}
/** Windows only starts .exe files by bare name, while npm installs Claude Code as claude.cmd, so look for both. */
export function findCommand(
  name: string,
  platform = process.platform as string,
  env: NodeJS.ProcessEnv = process.env,
  exists: (f: string) => boolean = fs.existsSync,
): Command {
  if (platform !== 'win32') return { file: name, shell: false };
  const w = path.win32,
    asCommand = (f: string): Command => ({ file: f, shell: /\.(cmd|bat)$/i.test(f) });
  if (/[\\/]/.test(name)) return asCommand(name);
  const dirs = (env.Path ?? env.PATH ?? '')
    .split(';')
    .map((d) => d.trim().replace(/^"|"$/g, ''))
    .filter(Boolean);
  if (env.USERPROFILE) dirs.push(w.join(env.USERPROFILE, '.local', 'bin'));
  if (env.LOCALAPPDATA) dirs.push(w.join(env.LOCALAPPDATA, 'Microsoft', 'WinGet', 'Links'));
  if (env.APPDATA) dirs.push(w.join(env.APPDATA, 'npm'));
  for (const ext of w.extname(name) ? [''] : ['.exe', '.cmd'])
    for (const d of dirs) {
      const f = w.join(d, name + ext);
      if (exists(f)) return asCommand(f);
    }
  return { file: name, shell: false };
}
/** Arguments for spawn(). A .cmd file has to go through the Windows shell, which needs everything quoted. */
export const spawnArgs = (c: Command, args: string[]): [string, string[], { shell: boolean; windowsHide: true }] =>
  c.shell
    ? [`"${c.file}"`, args.map((a) => `"${a}"`), { shell: true, windowsHide: true }]
    : [c.file, args, { shell: false, windowsHide: true }];

/** Unpack a .tar.bz2. The tar in Windows 10 cannot read bzip2, so that part falls back to JavaScript. */
export async function unpack(archive: string, dir: string, forceJs = false) {
  // Relative names: some versions of tar read "C:" as the name of another computer.
  const tar = (flags: string, f: string) =>
    execFileSync('tar', [flags, path.relative(dir, f)], { cwd: dir, stdio: 'ignore' });
  if (!forceJs)
    try {
      return void tar('-xjf', archive);
    } catch {
      /* no bzip2 support */
    }
  const { default: bunzip } = await import('unbzip2-stream'),
    plain = `${archive}.tar`;
  try {
    await pipeline(fs.createReadStream(archive), bunzip(), fs.createWriteStream(plain));
    tar('-xf', plain);
  } finally {
    fs.rmSync(plain, { force: true });
  }
}

const found = new Map<string, string>();
/** Full path of FFmpeg or ffprobe, which a fresh Windows install may not have on its path yet. */
export function tool(name: 'ffmpeg' | 'ffprobe'): string {
  if (!found.has(name)) {
    const { file } = findCommand(name);
    if (file === name) return file;
    found.set(name, file);
  }
  return found.get(name)!;
}
/** Stop a program and anything it started. */
export function stopTree(child: ChildProcess) {
  if (process.platform === 'win32' && child.pid)
    execFile('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }, () => {});
  else child.kill();
}
export function openInBrowser(url: string) {
  const [file, args]: [string, string[]] =
    process.platform === 'win32'
      ? ['cmd', ['/c', 'start', '', url]]
      : [process.platform === 'darwin' ? 'open' : 'xdg-open', [url]];
  execFile(file, args, { windowsHide: true }, () => {});
}
