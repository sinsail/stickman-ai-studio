/** Remotion wrapper: one cached bundle, one browser, per-scene clips keyed by content so unchanged scenes are never re-rendered. */
import { moveFile } from '../core/platform';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { bundle } from '@remotion/bundler';
import { makeCancelSignal, openBrowser, renderMedia, renderStill, selectComposition } from '@remotion/renderer';
import { config, p } from '../core/config';
import { Cancelled, checkCancelled, jobContext } from '../core/job';
import { hash } from '../core/store';
import { findBrowser } from './browser';

/** Hash of every source file that can change a scene. Thumbnail artwork is separate, so touching it never makes a finished video stale. */
export function engineHash(withThumbnails = false): string {
  const files: string[] = [];
  const walk = (d: string) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const f = path.join(d, e.name);
      if (e.isDirectory()) walk(f);
      else files.push(f);
    }
  };
  for (const d of [
    'animation-engine',
    'characters',
    'components',
    'subtitles',
    ...(withThumbnails ? ['remotion', 'thumbnail'] : []),
  ])
    walk(p('src', d));
  files.push(p('src/core/catalog.ts'), p('src/core/schema.ts'));
  return hash(
    files
      .sort()
      .filter((f) => /\.tsx?$/.test(f))
      .map((f) => fs.readFileSync(f, 'utf8'))
      .join('\n'),
  );
}
let bundled: Promise<string> | null = null,
  bundledFor = '';
export function getBundle(): Promise<string> {
  const h = engineHash(true);
  if (bundled && bundledFor === h) return bundled;
  bundledFor = h;
  const outDir = path.join(config.cache, `bundle-${h}`);
  bundled = fs.existsSync(path.join(outDir, 'index.html'))
    ? Promise.resolve(outDir)
    : bundle({
        entryPoint: p('src/remotion/index.ts'),
        publicDir: config.assets,
        outDir,
        enableCaching: true,
        onProgress: () => {},
      }).then((d) => {
        for (const old of fs.readdirSync(config.cache))
          if (old.startsWith('bundle-') && old !== `bundle-${h}`)
            fs.rmSync(path.join(config.cache, old), { recursive: true, force: true });
        return d;
      });
  bundled.catch(() => {
    bundled = null;
  });
  return bundled;
}
type Browser = Awaited<ReturnType<typeof openBrowser>>;
let browser: Promise<Browser> | null = null;
const browserExecutable = findBrowser();
const getBrowser = () => (browser ??= openBrowser('chrome', { browserExecutable, logLevel: 'error' }));
export async function closeBrowser() {
  if (browser) {
    const b = await browser.catch(() => null);
    browser = null;
    await b?.close({ silent: true });
  }
}
export const concurrency = () => config.concurrency || Math.max(1, Math.min(8, os.cpus().length));

async function composition(id: string, inputProps: Record<string, unknown>) {
  const [serveUrl, puppeteerInstance] = await Promise.all([getBundle(), getBrowser()]);
  return {
    serveUrl,
    puppeteerInstance,
    comp: await selectComposition({
      serveUrl,
      id,
      inputProps,
      puppeteerInstance,
      browserExecutable,
      logLevel: 'error',
    }),
  };
}
export async function renderClip(
  inputProps: Record<string, unknown>,
  output: string,
  o: { scale: number; crf: number; onProgress?: (k: number) => void },
) {
  const { serveUrl, comp, puppeteerInstance } = await composition('Scene', inputProps);
  fs.mkdirSync(path.dirname(output), { recursive: true });
  const tmp = output.replace(/\.mp4$/, `.${process.pid}.tmp.mp4`);
  checkCancelled();
  const { signal } = jobContext(),
    { cancelSignal, cancel } = makeCancelSignal();
  signal?.addEventListener('abort', cancel, { once: true });
  try {
    await renderMedia({
      cancelSignal,
      serveUrl,
      composition: comp,
      inputProps,
      codec: 'h264',
      outputLocation: tmp,
      muted: true,
      scale: o.scale,
      crf: o.crf,
      pixelFormat: 'yuv420p',
      x264Preset: o.scale < 1 ? 'veryfast' : 'fast',
      imageFormat: 'jpeg',
      jpegQuality: o.scale < 1 ? 80 : 92,
      concurrency: concurrency(),
      puppeteerInstance,
      browserExecutable,
      logLevel: 'error',
      overwrite: true,
      onProgress: ({ progress }) => o.onProgress?.(progress),
    });
  } catch (e) {
    fs.rmSync(tmp, { force: true });
    throw signal?.aborted ? new Cancelled() : e;
  } finally {
    signal?.removeEventListener('abort', cancel);
  }
  moveFile(tmp, output);
}
export async function renderFrame(
  id: string,
  inputProps: Record<string, unknown>,
  output: string,
  frame = 0,
  scale = 1,
) {
  const { serveUrl, comp, puppeteerInstance } = await composition(id, inputProps);
  fs.mkdirSync(path.dirname(output), { recursive: true });
  await renderStill({
    serveUrl,
    composition: comp,
    inputProps,
    output,
    frame: Math.min(frame, comp.durationInFrames - 1),
    scale,
    imageFormat: output.endsWith('.jpg') ? 'jpeg' : 'png',
    puppeteerInstance,
    browserExecutable,
    logLevel: 'error',
    overwrite: true,
  });
}
