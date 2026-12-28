/** Everything that is checked before a video is offered for approval. */
import { tool } from '../core/platform';
import fs from 'node:fs';
import { execFile } from 'node:child_process';
import { CAST, TRANSITIONS } from '../core/catalog';
import type { Report } from '../core/progress';
import { DIMENSIONS, sceneText, type Project } from '../core/schema';
import { projectDir, writeJson } from '../core/store';
import { tokenize } from '../animation-engine/cues';
import { resolveVideo, TRANSITION_SECONDS } from '../animation-engine/resolve';
import { loudness } from '../audio/mix';
import { decode } from '../audio/pcm';
import { isCurrent, videoFile } from '../render';
import { missingWords } from '../voiceover/align';
import { sceneProblems } from '../scene-generator/validate';
import { pickProvider, takeHash } from '../voiceover';
import { hasModel, hearNepali, transcribe } from '../voiceover/local';
import { scriptNotes } from '../storytelling/review';
import { subtitleCards } from '../subtitles/chunks';

export interface Check {
  name: string;
  status: 'pass' | 'warn' | 'fail' | 'skip';
  detail: string;
}
export interface QcReport {
  at: string;
  checks: Check[];
  ok: boolean;
  seconds: number;
}
const run = (cmd: string, args: string[]) =>
  new Promise<{ code: number; out: string; err: string }>((res) =>
    execFile(cmd, args, { maxBuffer: 1 << 26 }, (e, out, err) =>
      res({ code: e ? 1 : 0, out: String(out), err: String(err) }),
    ),
  );

export async function checkProject(p: Project, report: Report, o: { listen?: boolean } = {}): Promise<QcReport> {
  const checks: Check[] = [],
    v = resolveVideo(p),
    num = (i: number) => `scene ${i + 1}`;
  const add = (name: string, bad: string[], good: string, level: 'warn' | 'fail' = 'warn') =>
    checks.push({
      name,
      status: bad.length ? level : 'pass',
      detail: bad.length ? bad.slice(0, 6).join('; ') + (bad.length > 6 ? `; and ${bad.length - 6} more` : '') : good,
    });
  report({ stage: 'quality', message: 'Checking timing, sync and assets' });

  const off = Math.abs(v.seconds - p.input.duration) / p.input.duration;
  add(
    'Scene timing',
    [
      ...v.scenes.flatMap((R, i) =>
        R.duration < 1.2
          ? [`${num(i)} lasts only ${R.duration.toFixed(1)} s`]
          : R.duration > (p.settings.format === 'short' ? 13 : 22)
            ? [`${num(i)} runs ${R.duration.toFixed(1)} s without a cut`]
            : [],
      ),
      ...(off > 0.2 && (v.seconds > p.input.duration || off > 0.35)
        ? [`the video is ${v.seconds.toFixed(0)} s; you asked for ${p.input.duration} s`]
        : []),
    ],
    `${v.scenes.length} scenes, ${v.seconds.toFixed(1)} s`,
  );

  const provider = pickProvider(p),
    sync: string[] = [],
    silent = p.scenes.every((s) => p.voices[s.id]?.provider === 'silent' || !p.voices[s.id]);
  p.scenes.forEach((s, i) => {
    const t = p.voices[s.id];
    if (!t) return void sync.push(`${num(i)} has no narration`);
    if (t.provider !== 'recording' && t.hash !== takeHash(p, s, provider))
      sync.push(`${num(i)} narration is out of date`);
    // The Nepali recogniser mishears more letters, but that still places every word.
    if (t.aligned === 'model' && t.confidence < (p.input.language === 'ne' ? 0.55 : 0.7))
      sync.push(`${num(i)}: only ${Math.round(t.confidence * 100)}% of words were located in the audio`);
    if (t.words.some((w, k) => w.e < w.s || (k > 0 && w.s < t.words[k - 1].s - 0.01) || w.e > t.duration + 0.1))
      sync.push(`${num(i)} has word times out of order`);
  });
  if (silent)
    checks.push({
      name: 'Narration sync',
      status: 'warn',
      detail: 'There is no voice in this video; timing is estimated.',
    });
  else
    add(
      'Narration sync',
      sync,
      `${Object.values(p.voices).reduce((n, t) => n + t.words.length, 0)} words timed against the audio`,
      'fail',
    );

  const subs: string[] = [];
  v.scenes.forEach((R, i) => {
    const c = subtitleCards(R);
    c.forEach((q, k) => {
      const cps = q.words.map((w) => w.w).join(' ').length / Math.max(0.1, (c[k + 1]?.s ?? R.duration) - q.s);
      if (cps > 32) subs.push(`${num(i)} "${q.words.map((w) => w.w).join(' ')}" flashes by`);
      if (q.s > R.duration) subs.push(`${num(i)} has a caption after the scene ends`);
    });
    if (c.flatMap((q) => q.words).length !== tokenize(sceneText(R.scene)).length)
      subs.push(`${num(i)} captions do not match the script`);
  });
  if (p.settings.subtitles.show) add('Subtitle sync', subs, 'every word is captioned when it is spoken');
  else checks.push({ name: 'Subtitle sync', status: 'skip', detail: 'Subtitles are turned off.' });

  add(
    'Character consistency',
    p.scenes.flatMap((s, i) => [
      ...s.characters.filter((c) => !(c.cast in CAST)).map((c) => `${num(i)}: unknown character ${c.cast}`),
      ...s.lines
        .filter(
          (l) => l.speaker !== 'narrator' && !s.characters.some((c) => c.id === l.speaker || c.cast === l.speaker),
        )
        .map((l) => `${num(i)}: ${l.speaker} speaks off screen`),
    ]),
    `cast: ${[...new Set(p.scenes.flatMap((s) => s.characters.map((c) => CAST[c.cast]?.name)))].join(', ')}`,
    'fail',
  );
  add(
    'Missing assets',
    [
      ...p.scenes.flatMap((s) => sceneProblems(s).filter((m) => /does not exist|has no shapes|not defined/.test(m))),
      ...p.scenes.flatMap((s, i) => {
        const f = p.voices[s.id]?.file;
        return f && !fs.existsSync(projectDir(p.id, f)) ? [`${num(i)} audio file is missing`] : [];
      }),
    ],
    'every prop, background and sound exists',
    'fail',
  );
  add(
    'Animation cues',
    v.scenes.flatMap((R, i) => R.unmatchedCues.map((c) => `${num(i)}: "${c}" is not spoken, so its timing is a guess`)),
    'every beat is pinned to a spoken word',
  );
  add(
    'Transitions',
    p.scenes.flatMap((s, i) => [
      ...((TRANSITIONS as readonly string[]).includes(s.transition) ? [] : [`${num(i)}: unknown transition`]),
      ...(v.scenes[i].duration < TRANSITION_SECONDS * 3 ? [`${num(i)} is too short for its transition`] : []),
    ]),
    'all valid',
  );
  const claims = p.scenes.flatMap((s) => s.claims),
    count = (k: string) => claims.filter((c) => c.kind === k).length,
    unsourced = claims.filter((c) => c.kind === 'verified' && !c.source).length;
  const notes = scriptNotes(p),
    later = notes?.changed.length ? `scenes ${notes.changed.join(', ')} changed after the script check` : '';
  if (notes) {
    add(
      'Facts',
      [
        ...notes.facts.filter((f) => f.state === 'problem').map((f) => `scene ${f.n}: ${f.note || f.says}`),
        ...(notes.unproven ? [`${notes.unproven} not proven (listed under Checks)`] : []),
        ...(later ? [later] : []),
      ],
      `${notes.confirmed} statements found in their sources, word for word; ${notes.common} common knowledge`,
    );
    add(
      'Holds attention',
      [
        ...(notes.answered ? [] : ["a first-time viewer did not get the title's answer"]),
        ...notes.weak.map((s) => `scene ${s.n}: ${s.lost || s.why}`),
      ],
      `a first-time viewer wanted the next scene after ${notes.strong} of ${notes.read}, and never drifted off`,
    );
  } else
    checks.push({
      name: 'Facts',
      status: 'warn',
      detail: `Not compared with the sources yet: use "Check the script". The writer marked ${count('verified')} as sourced, ${count('general-knowledge')} as general knowledge and ${count('analogy')} as comparisons${unsourced ? `; ${unsourced} sourced without a source` : ''}`,
    });

  const nepali = p.input.language === 'ne';
  if (!silent && hasModel(nepali ? 'nepaliEar' : 'whisper') && o.listen !== false) {
    const bad: string[] = [];
    let hit = 0,
      total = 0;
    for (const [i, s] of p.scenes.entries()) {
      const t = p.voices[s.id];
      if (!t?.file || !fs.existsSync(projectDir(p.id, t.file))) continue;
      report({
        stage: 'quality',
        message: `Listening to scene ${i + 1}/${p.scenes.length}`,
        percent: i / p.scenes.length,
      });
      const want = tokenize(sceneText(s)),
        pcm = await decode(projectDir(p.id, t.file), 16000),
        heard = nepali ? (await hearNepali(pcm, 16000)).map((w) => w.w).join(' ') : await transcribe(pcm, 16000),
        miss = missingWords(sceneText(s), heard);
      hit += want.length - miss.length;
      total += want.length;
      if (miss.length / want.length > 0.25 && miss.length > 2 && t.duration < 29)
        bad.push(`${num(i)} may be mispronounced (${miss.slice(0, 4).join(', ')})`);
    }
    add(
      'Spoken words',
      bad,
      `a second speech model heard ${Math.round((hit / Math.max(1, total)) * 100)}% of the script`,
    );
  }

  const q = isCurrent(p, 'final') ? 'final' : isCurrent(p, 'preview') ? 'preview' : null;
  if (!q)
    checks.push({
      name: 'Video file',
      status: 'skip',
      detail: 'Not rendered yet (or changed since). Render, then check again.',
    });
  else {
    const f = videoFile(p, q);
    report({ stage: 'quality', message: `Playing back the ${q} file` });
    const [probe, play, loud] = await Promise.all([
      run(tool('ffprobe'), ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', f]),
      run(tool('ffmpeg'), [
        '-hide_banner',
        '-nostdin',
        '-i',
        f,
        '-vf',
        'scale=480:-2,blackdetect=d=0.4:pix_th=0.05,freezedetect=n=-62dB:d=3',
        '-af',
        'silencedetect=n=-50dB:d=2.5',
        '-f',
        'null',
        '-',
      ]),
      loudness(f),
    ]);
    const j = JSON.parse(probe.out),
      vs = j.streams.find((s: { codec_type: string }) => s.codec_type === 'video'),
      as = j.streams.find((s: { codec_type: string }) => s.codec_type === 'audio'),
      d = DIMENSIONS[p.settings.format],
      want = q === 'final' ? 1 : 0.5;
    const [a, b] = vs.r_frame_rate.split('/').map(Number);
    add(
      'Resolution',
      [
        ...(vs.width !== d.width * want || vs.height !== d.height * want
          ? [`the file is ${vs.width}x${vs.height}`]
          : []),
        ...(Math.abs(a / b - p.settings.fps) > 0.01 ? [`${(a / b).toFixed(2)} fps`] : []),
      ],
      `${vs.width}x${vs.height}, ${p.settings.fps} fps, ${vs.codec_name}${q === 'preview' ? ' (half-size preview; the final file is full size)' : ''}`,
      'fail',
    );
    const bad = [...play.err.matchAll(/(error|corrupt|invalid data)[^\n]*/gi)].map((m) => m[0]),
      black = [...play.err.matchAll(/black_start:([\d.]+)/g)].map((m) => `black picture at ${m[1]} s`),
      froze = [...play.err.matchAll(/freeze_start: ([\d.]+)/g)].map(
        (m) => `picture stops moving at ${Number(m[1]).toFixed(1)} s`,
      );
    add(
      'Playback',
      [
        ...(play.code ? ['the file does not play to the end'] : []),
        ...bad.slice(0, 2),
        ...black,
        ...froze,
        ...(Math.abs(Number(j.format.duration) - v.seconds) > 0.25
          ? [`the file is ${Number(j.format.duration).toFixed(2)} s but the timeline is ${v.seconds.toFixed(2)} s`]
          : []),
      ],
      'decoded start to finish, no black or frozen picture',
      play.code || black.length ? 'fail' : 'warn',
    );
    add(
      'Audio quality',
      [
        ...(!as ? ['no sound track'] : []),
        ...(Math.abs(loud.i + 14) > 1.5 ? [`loudness is ${loud.i} LUFS, target -14`] : []),
        ...(loud.tp > -0.5 ? [`peaks reach ${loud.tp} dB`] : []),
        ...[...play.err.matchAll(/silence_start: ([\d.]+)/g)]
          .filter((m) => Number(m[1]) < v.seconds - 3)
          .map((m) => `silence at ${Number(m[1]).toFixed(1)} s`),
      ],
      `${loud.i} LUFS, peak ${loud.tp} dBTP`,
    );
  }
  const r: QcReport = {
    at: new Date().toISOString(),
    checks,
    ok: !checks.some((c) => c.status === 'fail'),
    seconds: v.seconds,
  };
  writeJson(projectDir(p.id, 'quality.json'), r);
  return r;
}
