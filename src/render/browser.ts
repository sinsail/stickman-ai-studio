import fs from 'node:fs';
import { config } from '../core/config';
/** An already-installed Chrome, or null to let Remotion download its own headless shell. */
export function findBrowser(): string | null {
  const pw = '/opt/pw-browsers';
  const shells = fs.existsSync(pw)
    ? fs
        .readdirSync(pw)
        .filter((d) => d.startsWith('chromium_headless_shell-'))
        .flatMap((d) =>
          ['chrome-headless-shell-linux64/chrome-headless-shell', 'chrome-linux/headless_shell'].map(
            (q) => `${pw}/${d}/${q}`,
          ),
        )
    : [];
  return [config.browser, ...shells].find((f) => f && fs.existsSync(f)) ?? null;
}
