import { config } from '../core/config';
import type { Emotion } from '../core/catalog';
import type { Word } from '../core/schema';
import { tokenize } from '../animation-engine/cues';

const API = 'https://api.elevenlabs.io/v1';
async function call(route: string, body: unknown, query = ''): Promise<Response> {
  for (let i = 0; ; i++) {
    const r = await reach(`${API}${route}${query}`, { method: 'POST', headers: { 'xi-api-key': config.elevenlabs.key, 'content-type': 'application/json' }, body: JSON.stringify(body) });
    if (r.ok) return r;
    if ((r.status === 429 || r.status >= 500) && i < 3) { await new Promise((q) => setTimeout(q, 1500 * 2 ** i)); continue; }
    throw new Error(`ElevenLabs ${r.status}: ${(await r.text()).slice(0, 300)}`);
  }
}
const FEEL: Record<Emotion, { stability: number; style: number }> = {
  neutral: { stability: 0.5, style: 0.2 }, excited: { stability: 0.3, style: 0.6 }, curious: { stability: 0.42, style: 0.4 }, dramatic: { stability: 0.32, style: 0.65 }, playful: { stability: 0.34, style: 0.55 },
  serious: { stability: 0.62, style: 0.2 }, warm: { stability: 0.55, style: 0.3 }, whisper: { stability: 0.4, style: 0.5 }, urgent: { stability: 0.32, style: 0.55 }, sarcastic: { stability: 0.4, style: 0.6 },
};
export async function elevenSpeech(text: string, voiceId: string, emotion: Emotion, speed: number, context: { before?: string; after?: string }) {
  const r = await call(`/text-to-speech/${encodeURIComponent(voiceId)}/with-timestamps`, {
    text, model_id: config.elevenlabs.model, previous_text: context.before, next_text: context.after,
    voice_settings: { ...FEEL[emotion], similarity_boost: 0.8, use_speaker_boost: true, speed: Math.min(1.2, Math.max(0.7, speed)) },
  }, '?output_format=mp3_44100_128');
  const j = (await r.json()) as { audio_base64: string; alignment: { characters: string[]; character_start_times_seconds: number[]; character_end_times_seconds: number[] } };
  const al = j.alignment, words: Omit<Word, 'line'>[] = [];
  let cur = '', s = 0;
  al.characters.forEach((c, i) => {
    if (/\s/.test(c)) { if (cur) words.push({ w: cur, s, e: al.character_end_times_seconds[i - 1] }); cur = ''; return; }
    if (!cur) s = al.character_start_times_seconds[i];
    cur += c;
  });
  if (cur) words.push({ w: cur, s, e: al.character_end_times_seconds.at(-1)! });
  return { mp3: Buffer.from(j.audio_base64, 'base64'), words: words.length === tokenize(text).length ? words : null };
}
export const elevenSound = async (text: string, seconds?: number) => Buffer.from(await (await call('/sound-generation', { text, duration_seconds: seconds, prompt_influence: 0.5 })).arrayBuffer());
export const elevenMusic = async (prompt: string, ms: number) => Buffer.from(await (await call('/music', { prompt, music_length_ms: Math.round(Math.min(300000, Math.max(10000, ms))), force_instrumental: true })).arrayBuffer());
const reach: typeof fetch = (u, o) => fetch(u, o).catch((e) => { throw new Error(`Could not reach ElevenLabs: ${((e as Error).cause as Error)?.message ?? (e as Error).message}`); });
