/** Keys and choices live in .env, never in a project or a log. */
import fs from 'node:fs';
import { p, config } from '../core/config';
import { moveFile } from '../core/platform';

const EDITABLE = [
  'ANTHROPIC_API_KEY',
  'ELEVENLABS_API_KEY',
  'STUDIO_LLM',
  'STUDIO_AUDIO',
  'YOUTUBE_CLIENT_ID',
  'YOUTUBE_CLIENT_SECRET',
  'TIKTOK_CLIENT_KEY',
  'TIKTOK_CLIENT_SECRET',
  'META_APP_ID',
  'META_APP_SECRET',
  'META_LOGIN_CONFIG_ID',
] as const;
export type EnvName = (typeof EDITABLE)[number];

export function updateEnvText(text: string, values: Partial<Record<EnvName, string>>): string {
  let lines = text.split(/\r?\n/);
  for (const name of EDITABLE) {
    const value = values[name];
    if (value === undefined) continue;
    const line = `${name}=${value}`,
      at = lines.findIndex((l) => new RegExp(`^\\s*${name}\\s*=`).test(l));
    if (at >= 0) lines[at] = line;
    else lines = [...lines.filter((l, i) => l || i < lines.length - 1), line, ''];
  }
  return lines.join('\n');
}
/** Save to .env and use the new values straight away. */
export function saveEnv(values: Partial<Record<EnvName, string>>, file = p('.env')) {
  for (const [name, value] of Object.entries(values)) {
    if (!EDITABLE.includes(name as EnvName)) throw new Error(`"${name}" cannot be changed here.`);
    if (!/^[\w.-]*$/.test(value)) throw new Error('That does not look like a key. Copy it again without spaces.');
  }
  const before = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : fs.readFileSync(p('.env.example'), 'utf8');
  fs.writeFileSync(`${file}.tmp`, updateEnvText(before, values), { mode: 0o600 });
  moveFile(`${file}.tmp`, file);
  for (const [name, value] of Object.entries(values)) {
    if (value) process.env[name] = value;
    else delete process.env[name];
  }
  config.elevenlabs.key = process.env.ELEVENLABS_API_KEY ?? '';
  config.llm.provider = (process.env.STUDIO_LLM || 'auto') as typeof config.llm.provider;
}
