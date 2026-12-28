import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { CAST, type Emotion } from '../core/catalog';
import { config } from '../core/config';
import { checkCancelled } from '../core/job';
import type { Report } from '../core/progress';
import type { Project, Scene, VoiceTake, Word } from '../core/schema';
import { hash, projectDir } from '../core/store';
import { bounds, decode, resample, rmsOf, SR, writeWav } from '../audio/pcm';
import { estimateWords, tokenize } from '../animation-engine/cues';
import { alignLetters, alignWords, scriptWords } from './align';
import { ACTORS, actorSpeech, castActor, direction, isActor, type Passage, rehearse } from './actor';
import { cloneSpeech, MY_VOICE, myVoiceId, stretch } from './clone';
import { elevenSpeech } from './elevenlabs';
import { hasModel, hasNepali, hear, hearNepali, kokoro, nepali } from './local';

export type Provider = 'elevenlabs' | 'kokoro' | 'nepali' | 'silent';
export function pickProvider(p: Pick<Project, 'settings' | 'input'>): Provider {
  const want = p.settings.voice.provider;
  if (p.input.language === 'ne') return want !== 'silent' && hasNepali() ? 'nepali' : 'silent';
  if (want === 'elevenlabs' && !config.elevenlabs.key)
    throw new Error('ElevenLabs was chosen but ELEVENLABS_API_KEY is not set.');
  if (want === 'kokoro' && !hasModel('kokoro')) throw new Error('The local voice is not installed. Run: npm run setup');
  if (want === 'elevenlabs' || want === 'kokoro' || want === 'silent') return want;
  return config.elevenlabs.key ? 'elevenlabs' : hasModel('kokoro') ? 'kokoro' : 'silent';
}
/** Said before the script is written, because writing takes long and a silent video is no use to anyone. */
export function needVoice(input: Project['input'], settings: Project['settings']) {
  if (input.language !== 'ne' || settings.voice.provider === 'silent') return;
  if (settings.voice.provider !== 'auto') throw new Error('Videos in Nepali use the free Nepali voices only.');
  if (!hasNepali())
    throw new Error('Install the Nepali voices first: on the Setup page, or with "npm run setup -- --nepali".');
}
const PACE: Record<Emotion, number> = {
  neutral: 1,
  excited: 1.07,
  curious: 1.01,
  dramatic: 0.93,
  playful: 1.04,
  serious: 0.95,
  warm: 0.96,
  whisper: 0.9,
  urgent: 1.12,
  sarcastic: 0.96,
};
const PITCH: Record<string, number> = {
  kid: 1.17,
  robot: 1.06,
  villain: 0.88,
  boss: 0.92,
  nana: 1.03,
  professor: 0.99,
};
const roleOf = (scene: Scene, speaker: string) => {
  const cast = scene.characters.find((c) => c.id === speaker)?.cast ?? speaker;
  return CAST[cast]?.voice ?? 'host';
};
const NARRATORS: Record<string, number> = {
  bella: 1,
  nicole: 2,
  sarah: 3,
  sky: 4,
  adam: 5,
  michael: 6,
  emma: 7,
  isabella: 8,
  george: 9,
  lewis: 10,
};
interface NepaliVoice {
  model: 'nepali' | 'nepaliMan';
  sid: number;
  /** Brings a fast or slow speaker to the same pace. */
  pace: number;
}
/** The clearest speakers of the two free Nepali models, by how much of their speech a recogniser understood. */
const NEPALI: Record<string, NepaliVoice> = {
  sita: { model: 'nepali', sid: 15, pace: 0.9 },
  maya: { model: 'nepali', sid: 5, pace: 1 },
  asha: { model: 'nepali', sid: 1, pace: 1 },
  bikram: { model: 'nepaliMan', sid: 0, pace: 0.76 },
};
const NEPALI_ROLES: Record<string, NepaliVoice> = {
  host: NEPALI.bikram,
  kid: { model: 'nepali', sid: 2, pace: 1.02 },
  professor: NEPALI.bikram,
  boss: NEPALI.bikram,
  robot: { model: 'nepali', sid: 17, pace: 1 },
  villain: NEPALI.bikram,
  nana: { model: 'nepali', sid: 16, pace: 0.95 },
  friend: { model: 'nepali', sid: 13, pace: 1 },
};
export const NEPALI_VOICES = Object.keys(NEPALI);
/** The narrator that is really used: an English voice cannot read Nepali, and the other way round. */
const narratorOf = (p: Pick<Project, 'settings' | 'input'>) => {
  const name = p.settings.voice.narrator,
    local = name.toLowerCase() in NEPALI;
  return p.input.language === 'ne' ? (local ? name.toLowerCase() : 'sita') : local ? '' : name;
};
export const narratorChoices = () => ({
  nepali: NEPALI_VOICES,
  actors: ACTORS,
  kokoro: Object.keys(NARRATORS),
  elevenlabs: 'any ElevenLabs voice id',
});

const spoken = (s: string) =>
  s
    .replace(/[*_`#]/g, '')
    .replace(/\bA\.I\.(?=\s+[a-z])/g, 'AI')
    .replace(/\s*[—–]\s*/g, ', ')
    .replace(/…/g, '...')
    .trim();
const narratorId = (name: string) =>
  name === MY_VOICE ? `${MY_VOICE}:${myVoiceId()}` : isActor(name) ? `actor1:${name.toLowerCase()}` : name;
export const textKey = (s: Scene) => hash(s.lines.map((l) => [l.speaker, l.text]));
export function takeHash(p: Project, s: Scene, provider: Provider) {
  const v = p.settings.voice;
  return hash([
    3,
    provider,
    // The highlight is only drawn: changing it must not record the line again.
    s.lines.map((l) => ({ ...l, punch: undefined })),
    s.lines.map((l) =>
      l.speaker === 'narrator'
        ? narratorId(narratorOf(p))
        : `${isActor(narratorOf(p)) && provider !== 'silent' ? 'actor1:' : ''}${roleOf(s, l.speaker)}`,
    ),
    v.speed,
    p.settings.format,
    provider === 'elevenlabs' ? config.elevenlabs.model : '',
    ...(s.take ? [s.take] : []),
  ]);
}

/**
 * Which lines are spoken in one go. A lifelike voice says neighbouring lines as one passage, the way a person would;
 * starting afresh at every line is a large part of what sounds robotic. It makes its own small pauses, so only a long planned one splits them.
 */
export function passages(p: Project, s: Scene): number[][] {
  const out: number[][] = [];
  s.lines.forEach((l, i) => {
    const last = out.at(-1),
      before = s.lines[i - 1];
    if (
      last &&
      isActor(narratorOf(p)) &&
      l.speaker === before.speaker &&
      before.pause < 0.5 &&
      // Whispered lines are mixed at a lower level than spoken ones.
      (before.emotion === 'whisper') === (l.emotion === 'whisper') &&
      last.reduce((n, k) => n + s.lines[k].text.length, l.text.length) < 420
    )
      last.push(i);
    else out.push([i]);
  });
  return out;
}
function passage(p: Project, s: Scene, lines: number[]): Passage & { pitch: number } {
  const narrator = narratorOf(p),
    { speaker } = s.lines[lines[0]],
    emotions = lines.map((i) => s.lines[i].emotion);
  return {
    ...(speaker === 'narrator'
      ? { voice: narrator.toLowerCase(), how: direction(emotions), pitch: 1 }
      : castActor(roleOf(s, speaker), narrator, emotions)),
    text: lines.map((i) => spoken(s.lines[i].text)).join(' '),
    take: s.take,
  };
}

async function speakLines(
  p: Project,
  s: Scene,
  lines: number[],
  provider: Provider,
): Promise<{ pcm: Float32Array; words: Omit<Word, 'line'>[] | null }> {
  const i = lines[0],
    l = s.lines[i],
    narrator = l.speaker === 'narrator',
    role = narrator ? 'host' : roleOf(s, l.speaker),
    chosen = narratorOf(p);
  const pitch = narrator ? 1 : (PITCH[role] ?? 1),
    speed =
      p.settings.voice.speed * PACE[l.emotion] * (p.settings.format === 'short' && provider !== 'nepali' ? 1.07 : 1);
  let pcm: Float32Array,
    words: Omit<Word, 'line'>[] | null = null;
  if (provider === 'nepali') {
    const v = narrator ? NEPALI[chosen] : (NEPALI_ROLES[role] ?? NEPALI.sita),
      // The guest who shares the narrator's part sounds a little younger, so the two are never confused.
      tone = !narrator && role === 'host' ? 1.1 : pitch,
      a = await nepali(spoken(l.text), v.model, v.sid, (speed * v.pace) / tone);
    pcm = resample(a.pcm, a.rate * tone, SR);
  } else if (narrator && chosen === MY_VOICE) pcm = await cloneSpeech(spoken(l.text), speed, s.take);
  else if (isActor(chosen)) {
    const q = passage(p, s, lines),
      tuned = await stretch(
        (await actorSpeech(q)).pcm,
        (p.settings.voice.speed * (p.settings.format === 'short' ? 1.05 : 1)) / q.pitch,
      );
    pcm = q.pitch === 1 ? tuned : resample(tuned, SR * q.pitch, SR);
  } else if (provider === 'elevenlabs') {
    const id = narrator && chosen ? chosen : config.elevenlabs.voices[role];
    const r = await elevenSpeech(spoken(l.text), id, l.emotion, speed, {
      before: s.lines[i - 1]?.text,
      after: s.lines[i + 1]?.text,
    });
    const tmp = path.join(os.tmpdir(), `${hash([l, id, Math.random()])}.mp3`);
    fs.writeFileSync(tmp, r.mp3);
    pcm = await decode(tmp);
    fs.rmSync(tmp);
    words = r.words;
  } else {
    const sid =
      narrator && chosen
        ? (NARRATORS[chosen.toLowerCase()] ?? config.kokoro.voices.host)
        : (config.kokoro.voices[role] ?? 6);
    const a = await kokoro(spoken(l.text), sid, speed / pitch);
    pcm = resample(a.pcm, a.rate * pitch, SR);
  }
  if (role === 'robot')
    for (let k = 0; k < pcm.length; k++)
      pcm[k] = pcm[k] * (0.62 + 0.5 * Math.sin((k / SR) * 2 * Math.PI * 58)) + (k > 420 ? pcm[k - 420] * 0.28 : 0);
  const [a, b] = bounds(pcm, SR),
    from = Math.max(0, a - 0.03 * SR),
    out = pcm.slice(from, Math.min(pcm.length, b + 0.06 * SR));
  const gain = Math.min(6, (l.emotion === 'whisper' ? 0.07 : 0.115) / Math.max(1e-4, rmsOf(out)));
  for (let k = 0; k < out.length; k++) {
    const x = out[k] * gain;
    out[k] = Math.abs(x) > 0.75 ? Math.sign(x) * (0.75 + 0.24 * Math.tanh((Math.abs(x) - 0.75) / 0.24)) : x;
  }
  words = words?.map((w) => ({ ...w, s: Math.max(0, w.s - from / SR), e: Math.max(0.02, w.e - from / SR) })) ?? null;
  return { pcm: out, words };
}

export async function speakScene(p: Project, s: Scene, provider: Provider, key: string): Promise<VoiceTake> {
  const parts: Float32Array[] = [],
    words: Word[] = [];
  let t = 0,
    conf = 0,
    aligned: VoiceTake['aligned'] = 'model';
  const spokenTogether = passages(p, s);
  for (const [k, lines] of spokenTogether.entries()) {
    const r = await speakLines(p, s, lines, provider),
      dur = r.pcm.length / SR,
      last = s.lines[lines.at(-1)!],
      following = spokenTogether[k + 1] && s.lines[spokenTogether[k + 1][0]],
      sw = scriptWords(lines.map((i) => s.lines[i]));
    let ws: Omit<Word, 'line'>[];
    if (r.words && r.words.length === sw.length) {
      ws = r.words.map((w, k) => ({ ...w, w: sw[k].w }));
      conf += sw.length;
      aligned = 'provider';
    } else if (provider === 'nepali' || hasModel('align')) {
      const low = resample(r.pcm, SR, 16000),
        a =
          provider === 'nepali'
            ? alignLetters(sw, await hearNepali(low, 16000), 0.03, dur - 0.05)
            : alignWords(sw, await hear(low, 16000), 0.03, dur - 0.05);
      ws = a.words;
      conf += a.confidence * sw.length;
    } else {
      const e = estimateWords(lines.map((i) => s.lines[i])),
        k = dur / e.duration;
      ws = e.words.map((w) => ({ w: w.w, s: w.s * k, e: w.e * k }));
      aligned = 'estimate';
    }
    ws.forEach((w, i) => words.push({ w: w.w, s: w.s + t, e: Math.min(w.e, dur) + t, line: lines[sw[i]?.line ?? 0] }));
    const gap = following ? (last.speaker === following.speaker ? 0.1 : 0.2) + last.pause : last.pause;
    parts.push(r.pcm, new Float32Array(Math.round(gap * SR)));
    t += dur + Math.round(gap * SR) / SR;
  }
  const pcm = new Float32Array(parts.reduce((n, x) => n + x.length, 0));
  let o = 0;
  for (const x of parts) {
    pcm.set(x, o);
    o += x.length;
  }
  const file = `audio/${key}.wav`;
  await writeWav(projectDir(p.id, file), pcm);
  return {
    hash: key,
    file,
    duration: pcm.length / SR,
    words,
    provider,
    aligned,
    confidence: words.length ? conf / words.length : 0,
  };
}

const speaking = new Map<string, Promise<VoiceTake>>();
/** The player and a job may ask for the same narration at the same moment; it is spoken, and paid for, once. */
function speakOnce(p: Project, s: Scene, provider: Provider, key: string, meta: string) {
  const id = `${p.id}/${key}`;
  if (!speaking.has(id))
    speaking.set(
      id,
      speakScene(p, s, provider, key)
        .then((take) => {
          fs.writeFileSync(meta, JSON.stringify(take));
          return take;
        })
        .finally(() => speaking.delete(id)),
    );
  return speaking.get(id)!;
}
/** Scenes whose narration is missing, or was made for other words or another voice. */
export function unspoken(p: Project): Scene[] {
  const provider = pickProvider(p);
  return p.scenes.filter((s) => {
    const cur = p.voices[s.id];
    if (
      cur?.provider === 'recording' &&
      cur.hash.startsWith(`rec-${textKey(s)}`) &&
      cur.file &&
      fs.existsSync(projectDir(p.id, cur.file))
    )
      return false;
    return (
      !cur || cur.hash !== takeHash(p, s, provider) || (cur.file !== null && !fs.existsSync(projectDir(p.id, cur.file)))
    );
  });
}
/** Bring every scene's narration up to date. Only scenes whose words or voice changed are spoken again. */
export function ensureVoices(p: Project, report: Report, only?: string[]): Promise<string[]> {
  if (!hasSlowVoice(p)) return bringUpToDate(p, report, only);
  // One at a time: the player and a job may want the same passages, and two copies of a large voice do not fit in memory.
  const mine = turn.then(() => bringUpToDate(p, report, only));
  turn = mine.then(
    () => {},
    () => {},
  );
  return mine;
}
let turn: Promise<void> = Promise.resolve();
/** Voices that take minutes, and that read a line a little differently each time. */
export const hasSlowVoice = (p: Project) => narratorOf(p) === MY_VOICE || isActor(narratorOf(p));
async function bringUpToDate(p: Project, report: Report, only?: string[]): Promise<string[]> {
  const provider = pickProvider(p),
    changed: string[] = [],
    cacheDir = projectDir(p.id, 'audio'),
    todo = unspoken(p).filter((s) => !only || only.includes(s.id));
  if (provider === 'silent' && todo.length)
    report({
      stage: 'voice',
      level: 'warn',
      message:
        p.input.language === 'ne'
          ? 'The Nepali voices are not installed, so the video will be silent. Install them on the Setup page or run "npm run setup -- --nepali".'
          : 'No voice installed, so timing is estimated and the video will be silent. Run "npm run setup" or set ELEVENLABS_API_KEY.',
    });
  if (isActor(narratorOf(p)) && provider !== 'silent')
    await rehearse(
      todo
        .filter((s) => !fs.existsSync(path.join(cacheDir, `${takeHash(p, s, provider)}.json`)))
        .flatMap((s) => passages(p, s).map((lines) => passage(p, s, lines))),
      report,
    );
  for (const [i, s] of todo.entries()) {
    checkCancelled();
    const key = takeHash(p, s, provider),
      meta = path.join(cacheDir, `${key}.json`);
    if (p.voices[s.id]?.provider === 'recording')
      report({
        stage: 'voice',
        level: 'warn',
        message: `${s.id} was re-worded, so your recording no longer matches. Using the generated voice there.`,
      });
    if (provider === 'silent') {
      const e = estimateWords(s.lines, 172 * p.settings.voice.speed);
      p.voices[s.id] = {
        hash: key,
        file: null,
        duration: e.duration,
        words: e.words,
        provider,
        aligned: 'estimate',
        confidence: 0,
      };
    } else if (fs.existsSync(meta) && fs.existsSync(path.join(cacheDir, `${key}.wav`)))
      p.voices[s.id] = JSON.parse(fs.readFileSync(meta, 'utf8'));
    else {
      report({ stage: 'voice', message: `Narrating ${s.id} (${i + 1}/${todo.length})`, percent: i / todo.length });
      p.voices[s.id] = await speakOnce(p, s, provider, key, meta);
    }
    changed.push(s.id);
    report({ stage: 'voice', message: `Narrating ${s.id} (${i + 1}/${todo.length})`, percent: (i + 1) / todo.length });
  }
  for (const id of Object.keys(p.voices)) if (!p.scenes.some((s) => s.id === id)) delete p.voices[id];
  return changed;
}

/** Use the creator's own voice: one recording of the whole script (or of one scene) is cut and timed automatically. */
export async function importRecording(p: Project, file: string, report: Report, sceneId?: string) {
  const inNepali = p.input.language === 'ne',
    listen = inNepali ? hearNepali : hear;
  if (!hasModel(inNepali ? 'nepaliEar' : 'align'))
    throw new Error(`Aligning a recording needs the speech model. Run: npm run setup${inNepali ? ' -- --nepali' : ''}`);
  const scenes = sceneId ? p.scenes.filter((s) => s.id === sceneId) : p.scenes;
  if (!scenes.length) throw new Error(`No scene "${sceneId}".`);
  report({ stage: 'voice', message: 'Reading the recording' });
  const pcm = await decode(file),
    low = resample(pcm, SR, 16000),
    W = 1600,
    heard: { w: string; s: number; e: number }[] = [];
  const level = (i: number) => {
    let q = 0;
    for (let j = i; j < Math.min(low.length, i + W); j++) q += low[j] * low[j];
    return q;
  };
  for (let a = 0; a < low.length;) {
    // split at the quietest moment before 22 s
    let b = Math.min(low.length, a + 22 * 16000);
    if (b < low.length) {
      let best = b,
        q = Infinity;
      for (let i = a + 12 * 16000; i < b; i += W / 2) {
        const v = level(i);
        if (v < q) {
          q = v;
          best = i + W / 2;
        }
      }
      b = best;
    }
    for (const w of await listen(low.slice(a, b), 16000)) heard.push({ ...w, s: w.s + a / 16000, e: w.e + a / 16000 });
    a = b;
    report({ stage: 'voice', message: 'Transcribing', percent: a / low.length });
  }
  const script = scenes.flatMap((s, k) => tokenize(s.lines.map((l) => l.text).join(' ')).map((w) => ({ w, line: k })));
  const { words, confidence } = alignWords(script, heard, 0, pcm.length / SR);
  if (confidence < 0.5)
    throw new Error(
      `Only ${Math.round(confidence * 100)}% of the script was recognised in that recording. Is it the right file for this project?`,
    );
  for (const [k, s] of scenes.entries()) {
    const mine = words.filter((w) => w.line === k),
      prev = words.filter((w) => w.line === k - 1).at(-1),
      next = words.find((w) => w.line === k + 1);
    const a = Math.max(0, prev ? Math.max((prev.e + mine[0].s) / 2, mine[0].s - 0.15) : mine[0].s - 0.12),
      b = Math.min(
        pcm.length / SR,
        next ? Math.min((mine.at(-1)!.e + next.s) / 2 + 0.05, mine.at(-1)!.e + 0.3) : mine.at(-1)!.e + 0.3,
      );
    const cut = pcm.slice(Math.floor(a * SR), Math.floor(b * SR)),
      g = 0.115 / Math.max(1e-4, rmsOf(cut)),
      key = `rec-${textKey(s)}-${hash([file, fs.statSync(file).mtimeMs, a])}`;
    for (let i = 0; i < cut.length; i++) cut[i] *= Math.min(8, g);
    await writeWav(projectDir(p.id, `audio/${key}.wav`), cut);
    let li = 0,
      n = 0;
    const counts = s.lines.map((l) => tokenize(l.text).length);
    const ws = mine.map((w) => {
      while (li < counts.length - 1 && n >= counts[li]) {
        n = 0;
        li++;
      }
      n++;
      return { w: w.w, s: w.s - a, e: w.e - a, line: li };
    });
    p.voices[s.id] = {
      hash: key,
      file: `audio/${key}.wav`,
      duration: cut.length / SR,
      words: ws,
      provider: 'recording',
      aligned: 'model',
      confidence,
    };
  }
  return confidence;
}
const SAMPLE = "Here's something strange. Everything you're about to see was drawn with sticks.";
const NEPALI_SAMPLE = 'एउटा अचम्मको कुरा सुन्नुहोस्। तपाईंले अब देख्ने सबै कुरा धर्काले बनेको हो।';
const ACTOR_SAMPLE =
  "Okay, so here's something strange. Everything you're about to see... was drawn with sticks. Yeah, I know.";
const level = (pcm: Float32Array) => {
  const g = Math.min(6, 0.115 / Math.max(1e-4, rmsOf(pcm)));
  return pcm.map((x) => x * g);
};
/** A short line spoken by one of the voices, kept so it plays instantly the next time. */
export async function voiceSample(name: string): Promise<string> {
  if (name === MY_VOICE) {
    const file = path.join(config.cache, 'voices', `${MY_VOICE}-${myVoiceId()}.wav`);
    if (!fs.existsSync(file)) await writeWav(file, level(await cloneSpeech(SAMPLE, 1)));
    return path.resolve(file);
  }
  if (isActor(name)) {
    const file = path.join(config.cache, 'voices', `actor1-${name.toLowerCase()}.wav`);
    if (!fs.existsSync(file)) {
      const q = { voice: name.toLowerCase(), text: ACTOR_SAMPLE, how: direction(['curious', 'playful']), take: 0 },
        { pcm } = await actorSpeech(q);
      await writeWav(file, level(await stretch(pcm, 1)));
    }
    return path.resolve(file);
  }
  const local = NEPALI[name.toLowerCase()];
  if (local) {
    if (!hasNepali()) throw new Error('Install the Nepali voices first.');
    const file = path.join(config.cache, 'voices', `ne-${name.toLowerCase()}.wav`);
    if (!fs.existsSync(file)) {
      const a = await nepali(NEPALI_SAMPLE, local.model, local.sid, local.pace);
      await writeWav(file, level(resample(a.pcm, a.rate, SR)));
    }
    return path.resolve(file);
  }
  const sid = NARRATORS[name.toLowerCase()];
  if (sid === undefined) throw new Error('There is no such voice.');
  if (!hasModel('kokoro')) throw new Error('Install the free voices first.');
  const file = path.join(config.cache, 'voices', `${name.toLowerCase()}.wav`);
  if (!fs.existsSync(file)) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const a = await kokoro(SAMPLE, sid, 1);
    await writeWav(file, resample(a.pcm, a.rate, SR));
  }
  return path.resolve(file);
}
