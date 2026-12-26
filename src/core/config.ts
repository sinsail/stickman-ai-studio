import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const p = (...parts: string[]) => path.join(ROOT, ...parts);
const file = JSON.parse(fs.readFileSync(p('config/studio.json'), 'utf8'));

export const config = {
  projects: process.env.STUDIO_PROJECTS_DIR ?? p('projects'),
  renders: process.env.STUDIO_RENDERS_DIR ?? p('renders'),
  models: process.env.STUDIO_MODELS_DIR ?? p('models'),
  /** The creator's own rules and voice. Private: never committed. */
  style: process.env.STUDIO_STYLE_DIR ?? p('my-style'),
  assets: p('assets'),
  cache: p('.cache'),
  llm: {
    provider: (process.env.STUDIO_LLM ?? 'auto') as 'auto' | 'anthropic' | 'claude-code' | 'offline',
    model: process.env.STUDIO_MODEL ?? (file.llm.model as string),
    effort: (process.env.STUDIO_EFFORT ?? file.llm.effort) as 'low' | 'medium' | 'high',
    claudeBin: process.env.CLAUDE_BIN ?? 'claude',
  },
  elevenlabs: {
    key: process.env.ELEVENLABS_API_KEY ?? '',
    model: process.env.ELEVENLABS_MODEL ?? (file.elevenlabs.model as string),
    voices: file.elevenlabs.voices as Record<string, string>,
  },
  kokoro: { voices: file.kokoro.voices as Record<string, number> },
  browser: process.env.STUDIO_BROWSER ?? '',
  port: Number(process.env.PORT ?? 4321),
  concurrency: Number(process.env.STUDIO_CONCURRENCY ?? 0),
};
export const hasAnthropicKey = () => Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
if (process.env.HTTPS_PROXY || process.env.https_proxy) {
  const { EnvHttpProxyAgent, setGlobalDispatcher } = await import('undici');
  setGlobalDispatcher(new EnvHttpProxyAgent());
}
