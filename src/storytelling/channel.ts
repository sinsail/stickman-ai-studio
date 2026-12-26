/** The channel's own settings: the brackets the owner fills in. They reach every prompt. */
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { CAST } from '../core/catalog';
import { config } from '../core/config';
import { writeJson } from '../core/store';

const text = (max: number) => z.string().trim().max(max);
export const Channel = z.object({
  name: text(80).default(''),
  topics: text(400).default(
    'psychology of everyday behavior, motivation, ideas from thinkers such as Naval Ravikant, publicly available brain research',
  ),
  audience: text(300).default(''),
  /** Which of the studio's own characters hosts. */
  host: z.enum(Object.keys(CAST) as [string, ...string[]]).default('stix'),
  hostName: text(40).default(''),
  personality: text(300).default(''),
  tone: text(200).default('plain, warm, curious'),
});
export type Channel = z.infer<typeof Channel>;
const file = () => path.join(config.style, 'channel.json');

export function readChannel(): Channel {
  try {
    return Channel.parse(JSON.parse(fs.readFileSync(file(), 'utf8')));
  } catch {
    return Channel.parse({});
  }
}
export function saveChannel(changes: unknown) {
  const next = Channel.parse({ ...readChannel(), ...(changes as object) });
  fs.mkdirSync(config.style, { recursive: true });
  writeJson(file(), next);
  return next;
}
export function missingSettings(c = readChannel()) {
  return [
    !c.name && 'channel name',
    !c.audience && 'audience',
    !c.hostName && 'character name',
    !c.personality && 'character personality',
  ].filter((x): x is string => Boolean(x));
}
export const channelNote = (c = readChannel()) =>
  [
    'THE CHANNEL',
    c.name && `Name: ${c.name}`,
    `Topics: ${c.topics}`,
    c.audience && `Audience: ${c.audience}`,
    `Tone: ${c.tone}. Talks to one person as "you".`,
    c.hostName || c.personality
      ? `Host: the character with cast id "${c.host}"${c.hostName ? `, called ${c.hostName}` : ''}. ${c.personality ? `Acts like this: ${c.personality}. ` : ''}The narrator is this host.`
      : `Host: a neutral narrator with no name and no life story. On screen the main character is cast id "${c.host}".`,
  ]
    .filter(Boolean)
    .join('\n');
