/** One way of talking to the platforms: clear errors, and no secrets in them. */
import fs from 'node:fs';
import { signal, sleep } from './wait';

export class PlatformError extends Error {
  constructor(
    message: string,
    readonly status = 0,
    readonly code = '',
  ) {
    super(message);
  }
}
/** The platforms each wrap their errors differently. */
function reason(body: any, status: number) {
  const e = body?.error;
  const text =
    (typeof e === 'object' && (e?.error_user_msg || e?.message)) ||
    body?.debug_info?.message ||
    body?.error_description ||
    (typeof e === 'string' && e) ||
    `it answered with error ${status}`;
  // An answer can repeat the address that was called, sign-in code included.
  return String(text)
    .replace(/(access_token|client_secret|refresh_token|code)=[^&\s"]+/gi, '$1=…')
    .slice(0, 400);
}
export async function call<T = any>(platform: string, url: string | URL, init: RequestInit = {}): Promise<T> {
  let r: Response;
  try {
    r = await fetch(url, { ...init, signal: init.signal ?? signal(120_000) });
  } catch (e) {
    signal().throwIfAborted();
    throw new PlatformError(`${platform} could not be reached. Check the internet connection. (${(e as Error).name})`);
  }
  const body = await r.json().catch(() => ({})),
    // TikTok puts an "ok" error into good answers.
    code = String(body?.error?.code ?? body?.error?.errors?.[0]?.reason ?? body?.error ?? '');
  if (!r.ok || (body?.error && code !== 'ok'))
    throw new PlatformError(`${platform} said no: ${reason(body, r.status)}`, r.status, code);
  return body as T;
}
export const form = (values: Record<string, string>) => ({
  method: 'POST',
  headers: { 'content-type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams(values),
});
export const json = (token: string, body: unknown): RequestInit => ({
  method: 'POST',
  headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json; charset=UTF-8' },
  body: JSON.stringify(body),
});
export async function readPart(file: string, from: number, to: number) {
  const f = await fs.promises.open(file);
  try {
    const data = Buffer.alloc(to - from);
    let at = 0;
    while (at < data.length) {
      const { bytesRead } = await f.read(data, at, data.length - at, from + at);
      if (!bytesRead) throw new Error('The video file changed while it was being uploaded.');
      at += bytesRead;
    }
    return new Uint8Array(data);
  } finally {
    await f.close();
  }
}
/** Ask again and again until the platform has an answer. */
export async function until<T>(ask: () => Promise<T | null>, minutes: number, every = 5000): Promise<T | null> {
  for (const end = Date.now() + minutes * 60_000; Date.now() < end;) {
    const answer = await ask();
    if (answer !== null) return answer;
    await sleep(every);
  }
  return null;
}
