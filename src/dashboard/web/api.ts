/** Talking to the studio's local server. */
import type { Language } from '../../core/language';
import type { Project } from '../../core/schema';
import type { IdeaList } from '../../research/ideas';
import type { Pitch as FullPitch } from '../../research/pitch';
import type { Channel } from '../../storytelling/channel';
import type { PublicAccount } from '../../publish/accounts';
import type { Uploaded } from '../../publish';
import type { ScriptNotes } from '../../storytelling/review';
import type { firstTest, ResultRow } from '../../storytelling/results';

export interface Check {
  id: string;
  name: string;
  state: 'ok' | 'missing' | 'optional';
  detail: string;
}
export interface Status {
  brain: 'anthropic' | 'claude-code' | 'offline';
  model: string;
  elevenlabs: boolean;
  kokoro: boolean;
  align: boolean;
  voices: string[];
  /** Slow, large voices that sound more like a person. */
  nepali: { installed: boolean; voices: string[] };
  lifelike: { installed: boolean; voices: string[] };
  /** The free copy of the creator's own voice. */
  myVoice: { ready: boolean; installed: boolean };
  sample: boolean;
  checks: Check[];
  keys: { anthropic: boolean; elevenlabs: boolean };
  cloudAudio: boolean;
  /** Has the studio learned the creator's voice? */
  voice: boolean;
  channel: Channel & { missing: string[] };
  folders: { projects: string; renders: string };
  accounts: PublicAccount[];
  logins: { id: 'youtube' | 'meta' | 'tiktok'; keys: boolean; redirect: string }[];
}
export interface Row {
  id: string;
  title: string;
  format: 'short' | 'long';
  status: Project['status'];
  scenes: number;
  updatedAt: string;
  picture?: string;
}
export interface Draft {
  id: string;
  createdAt: string;
  input: { topic: string; language: Language; url?: string; duration: number };
  error?: string;
}
export interface Job {
  id: number;
  label: string;
  projectId?: string;
  inline?: boolean;
  state: 'running' | 'done' | 'failed' | 'stopped';
  startedAt: number;
  log: { stage: string; message: string; percent?: number; level?: string }[];
  message?: string;
  changed?: string[];
}
export interface Media {
  url: string;
  current: boolean;
  mb: number;
}
export interface View {
  project: Project;
  history: { cursor: number; entries: { version: number; at: string; note: string }[] };
  canRedo: boolean;
  preview: Media | null;
  final: Media | null;
  qc: { ok: boolean; checks: { name: string; status: string; detail: string }[] } | null;
  thumbs: string[];
  youtube: { title: string; altTitles: string[]; description: string; tags: string[]; forKids: boolean };
  ownerCheck: string[];
  review: ScriptNotes | null;
  ownMusic: boolean;
  uploads: Uploaded[];
}
export type { Channel, IdeaList, PublicAccount, ResultRow };
export type Pitch = Omit<FullPitch, 'research'> & { sources: { title: string; url: string }[] };
export interface Results {
  rows: ResultRow[];
  test: ReturnType<typeof firstTest>;
}
export interface Guide {
  rules: string;
  ownRules: boolean;
  voice: string;
  limit: number;
  channel: Channel;
}
export interface Voice {
  id: string;
  name: string;
  preview?: string;
}

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';
export async function api<T = unknown>(url: string, body?: unknown, method?: Method): Promise<T> {
  const form = body instanceof FormData;
  const r = await fetch(url, {
    method: method ?? (body === undefined ? 'GET' : 'POST'),
    ...(body !== undefined && {
      headers: form ? undefined : { 'content-type': 'application/json' },
      body: form ? body : JSON.stringify(body),
    }),
  }).catch(() => {
    throw new Error('The studio is not running. Start it again, then reload this page.');
  });
  const reply = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(reply.error ?? 'Something went wrong.');
  return reply as T;
}
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export const STATUS: Record<Project['status'], string> = {
  draft: 'Not rendered yet',
  previewed: 'Previewed',
  rendered: 'Waiting for your approval',
  approved: 'Approved',
};
export const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));
