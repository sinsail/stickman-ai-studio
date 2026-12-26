/** Starts the dashboard: npm run dashboard (add -- --open to open the browser too). */
import path from 'node:path';
import * as esbuild from 'esbuild';
import { config, p as root } from '../core/config';
import { openInBrowser } from '../core/platform';
import { closeBrowser } from '../render/engine';
import { createApp } from './app';

const url = `http://localhost:${config.port}`,
  open = process.argv.includes('--open');

/** Starting it twice should show the studio that is already running, not an error. */
const alreadyRunning = () =>
  fetch(`${url}/api/status`, { signal: AbortSignal.timeout(3000) })
    .then(async (r) => 'brain' in ((await r.json()) as object))
    .catch(() => false);

await esbuild.build({
  entryPoints: [root('src/dashboard/web/app.tsx')],
  bundle: true,
  outdir: path.join(config.cache, 'web'),
  jsx: 'automatic',
  define: { 'process.env.NODE_ENV': '"production"' },
  minify: true,
  external: ['/fonts/*'],
  logLevel: 'error',
});
const { app, jobs } = createApp();
const server = app.listen(config.port, '127.0.0.1', () => {
  console.log(
    `\nStickman AI Studio is open at ${url}\nKeep this window open while you use it. Press Ctrl+C to stop.\n`,
  );
  if (open) openInBrowser(url);
});
server.on('error', async (e: NodeJS.ErrnoException) => {
  if (e.code === 'EADDRINUSE' && (await alreadyRunning())) {
    console.log(`The studio is already running at ${url}`);
    if (open) openInBrowser(url);
    process.exit(0);
  }
  console.error(
    e.code === 'EADDRINUSE'
      ? `Another program is using port ${config.port}. Put PORT=4400 in the .env file and start again.`
      : e.message,
  );
  process.exit(1);
});
for (const s of ['SIGINT', 'SIGTERM'] as const)
  process.on(s, () => {
    jobs.stop();
    void closeBrowser().finally(() => process.exit(0));
  });
