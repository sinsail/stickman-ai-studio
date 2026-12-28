import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
process.env.STUDIO_PROJECTS_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-test-'));
process.env.STUDIO_STYLE_DIR = path.join(process.env.STUDIO_PROJECTS_DIR, 'style');
process.env.STUDIO_MODELS_DIR = path.join(process.env.STUDIO_PROJECTS_DIR, 'models');
process.env.STUDIO_LLM = 'offline';
const { resolveCue, estimateWords, tokenize } = await import('../src/animation-engine/cues');
const { resolveScene, resolveVideo } = await import('../src/animation-engine/resolve');
const { charState, propState, cameraAt } = await import('../src/animation-engine/world');
const { alignWords } = await import('../src/voiceover/align');
const { cloneSpeech, pickVoice, saveMyVoice, speakable, takeScore, MY_VOICE } = await import('../src/voiceover/clone');
const { takeHash } = await import('../src/voiceover');
const { writeWav } = await import('../src/audio/pcm');
const { chunkWords, subtitleCards } = await import('../src/subtitles/chunks');
const { normalizeScene, sceneProblems } = await import('../src/scene-generator');
const { heuristicVisual } = await import('../src/scene-generator/heuristic');
const { quickEdit } = await import('../src/video-editor/rules');
const { editProject } = await import('../src/video-editor');
const { extractJson } = await import('../src/scriptwriter/llm');
const { lintScript, openingProblems, planFor } = await import('../src/storytelling/structure');
const { Project, Scene, ScriptDraft, Settings } = await import('../src/core/schema');
const { commitProject, loadProject, undo, redo, history, projectDir } = await import('../src/core/store');
const { clipKey } = await import('../src/render');
const { captions } = await import('../src/subtitles/export');
const { wobble } = await import('../src/components/Boil');
const cat = await import('../src/core/catalog');
const { sound } = await import('../src/audio/synth');
const demo = JSON.parse(fs.readFileSync(new URL('../templates/demo.json', import.meta.url), 'utf8'));
const make = (id = 'test') =>
  Project.parse({
    id,
    createdAt: '',
    updatedAt: '',
    input: { topic: 'x' },
    settings: {},
    script: { title: 'Test', hooks: [1, 2, 3].map((n) => ({ text: `h${n}` })) },
    scenes: demo.scenes,
  });

test('cues find spoken phrases, offsets and percentages', () => {
  const { words, duration } = estimateWords([{ text: 'But you only have one delivery truck.' }]);
  assert.equal(resolveCue('delivery truck', words, duration), words[5].s);
  assert.ok(Math.abs(resolveCue('delivery truck +0.4', words, duration)! - words[5].s - 0.4) < 1e-9);
  assert.equal(resolveCue('50%', words, duration), duration / 2);
  assert.equal(resolveCue('banana split', words, duration), null);
});
test('alignment survives a misheard and a missing word', () => {
  const script = tokenize('the quick brown fox jumps').map((w) => ({ w, line: 0 }));
  const { words, confidence } = alignWords(
    script,
    [
      { w: 'the', s: 0, e: 0.1 },
      { w: 'quack', s: 0.2, e: 0.4 },
      { w: 'fox', s: 0.9, e: 1.1 },
      { w: 'jumps', s: 1.2, e: 1.5 },
    ],
    0,
    1.6,
  );
  assert.equal(words[1].s, 0.2);
  assert.equal(words[3].s, 0.9);
  assert.ok(words[2].s >= words[1].s && words[2].e <= 0.9 + 1e-6);
  assert.equal(confidence, 0.8);
});
test('a missed word between two overlapping words stays in order', () => {
  const { words } = alignWords(
    ['every', "one's", 'a', 'bumper'].map((w) => ({ w, line: 0 })),
    [
      { w: 'every', s: 4.72, e: 5.26 },
      { w: 'a', s: 5.24, e: 5.36 },
      { w: 'bumper', s: 5.36, e: 5.7 },
    ],
    0,
    5.75,
  );
  for (let i = 0; i < words.length; i++) {
    assert.ok(words[i].e >= words[i].s);
    if (i) assert.ok(words[i].s >= words[i - 1].s);
  }
});
test('every action, prop, background and sound in the catalogue can be drawn or played', () => {
  const s = Scene.parse({
    id: 's01',
    lines: [{ text: 'one two three four five six seven eight' }],
    characters: [{ id: 'stix', cast: 'stix' }],
    props: Object.keys(cat.PROP_TYPES).map((type) => ({ id: type, type })),
    timeline: [...Object.keys(cat.CHARACTER_ACTIONS), ...Object.keys(cat.CHARACTER_MODIFIERS)].map((a, i) => ({
      at: `${i * 2}%`,
      target: 'stix',
      do: a,
      to: 70,
      text: 'x',
    })),
  });
  const R = resolveScene(s, Settings.parse({}), undefined, { index: 0, total: 1 });
  for (let t = 0; t < R.duration; t += 0.1) {
    const c = charState(R, 'stix', t),
      cam = cameraAt(R, t);
    assert.ok([c.x, c.y, cam.cx, cam.z].every(Number.isFinite), `broken at ${t}`);
    assert.ok(Object.values(c.sk).every((v) => (typeof v === 'number' ? Number.isFinite(v) : true)));
  }
  for (const id of Object.keys(R.props)) assert.ok(Number.isFinite(propState(R, id, 1).x));
  for (const q of cat.SFX) assert.ok(sound(q).length > 100 && sound(q).every(Number.isFinite), q);
});
test('captions keep every word in order and never overlap', () => {
  const { words } = estimateWords([
    { text: 'Imagine you have to deliver one hundred packages. But you only have one truck, and it is small.' },
  ]);
  for (const f of ['short', 'long'] as const) {
    const c = chunkWords(words, f);
    assert.deepEqual(
      c.flatMap((x) => x.words),
      words,
    );
    for (let i = 1; i < c.length; i++) assert.ok(c[i].s >= c[i - 1].e - 1e-9);
  }
  assert.ok(captions(make()).every((c, i, a) => c.e > c.s && (!i || c.s >= a[i - 1].e - 1e-6)));
});
test('the opening line is one large card with its key words marked', () => {
  const text =
      'You read the whole page, and your brain read none of it. So where did it go? Nobody saw it leave the room.',
    scene = Scene.parse({
      id: 's01',
      lines: [
        { text, punch: 'none of it' },
        { speaker: 'stix', text: 'Not me.' },
      ],
    });
  const { words } = estimateWords(scene.lines);
  for (const format of ['long', 'short'] as const) {
    const settings = Settings.parse({ format }),
      cards = subtitleCards({ index: 0, scene, settings, words });
    assert.deepEqual(
      cards.flatMap((c) => c.words),
      words,
    );
    for (let i = 1; i < cards.length; i++) assert.ok(cards[i].s >= cards[i - 1].e - 1e-9);
    assert.equal(cards.flatMap((c) => (c.punch ?? []).map((i) => c.words[i].w)).join(' '), 'none of it.');
    assert.ok(cards[0].opening && !cards.at(-1)!.opening);
    if (format === 'long') assert.equal(cards[0].words.length, 12);
    assert.ok(!subtitleCards({ index: 1, scene, settings, words }).some((c) => c.opening));
  }
});
test('the opening line has to work as a subtitle', () => {
  const check = (text: string, punch?: string) =>
    openingProblems([{ lines: Scene.shape.lines.parse([{ text, punch }]) }]);
  assert.deepEqual(check('You read the whole page. Your brain read none of it.', 'none of it'), []);
  assert.match(check('You read the whole page.')[0], /needs "punch"/);
  assert.match(check('You read the whole page.', 'every page')[0], /needs "punch"/);
  assert.match(check('You read the whole page.', 'read the whole page')[0], /needs "punch"/);
  assert.match(check('Welcome back, today is strange.', 'strange')[0], /announc|greeting/);
  assert.match(
    check(
      'Attention is a complex process that involves several regions of the brain working together at once.',
      'brain',
    )[0],
    /12 words/,
  );
});
test('invented props and speakers are repaired, not crashed on', () => {
  const s = Scene.parse({
    id: 's01',
    lines: [{ text: 'Look at the flux capacitor glow now' }, { speaker: 'pip', text: 'Wow' }],
    characters: [{ id: 'stix', cast: 'stix', x: 50 }],
    props: [{ id: 'a', type: 'flux capacitor', x: 50 }],
    timeline: [
      { at: 'glow', target: 'a', do: 'glow' },
      { at: 'x', target: 'ghost', do: 'jump' },
      { at: 'now', target: 'stix', do: 'levitate' },
    ],
  });
  assert.ok(sceneProblems(s).length >= 3);
  const n = normalizeScene(s, Settings.parse({}));
  assert.equal(sceneProblems(n).filter((m) => /exist|not defined|not an action/.test(m)).length, 0);
  assert.ok(n.characters.some((c) => c.id === 'pip'));
  assert.notEqual(Math.round(n.props[0].x), 50);
});
test('word tiles in a row do not overlap', () => {
  const n = normalizeScene(
    Scene.parse({
      id: 's01',
      lines: [{ text: 'hello there my friend' }],
      props: ['Ladies', 'and', 'gentlemen'].map((label, i) => ({
        id: label,
        type: 'token',
        label,
        x: 30 + i * 8,
        y: 50,
        size: 'large',
      })),
    }),
    Settings.parse({ format: 'short' }),
  );
  const w = (l: string, s: unknown) =>
    (Math.max(50, l.length * 13 + 18) * 244 * Number(typeof s === 'number' ? s : 1.55)) / 1080;
  const a = n.props.map((p) => ({ x: p.x, w: w(p.label!, p.size) }));
  for (let i = 1; i < a.length; i++) assert.ok(a[i].x - a[i].w / 2 >= a[i - 1].x + a[i - 1].w / 2);
});
test('an edit changes only what it names, and undo restores the exact original', async () => {
  const p = make();
  commitProject(p, 'Original version');
  const before = JSON.stringify(p.scenes);
  const r = await editProject(p, 'Increase the subtitle size', () => {});
  assert.equal(r.project.settings.subtitles.scale, 1.25);
  assert.deepEqual(r.changed, []);
  assert.equal(p.settings.subtitles.scale, 1);
  undo('test');
  assert.equal(loadProject('test').settings.subtitles.scale, 1);
  assert.equal(JSON.stringify(loadProject('test').scenes), before);
  redo('test');
  assert.equal(loadProject('test').settings.subtitles.scale, 1.25);
  assert.equal(history('test').entries.length, 2);
});
test('undo returns to what the edit was made from, even after an earlier undo', async () => {
  const p = make('tree');
  commitProject(p, 'one');
  await editProject(p, 'Increase the subtitle size', () => {});
  undo('tree');
  await editProject(loadProject('tree'), 'Make the background simpler', () => {});
  const back = undo('tree').project;
  assert.equal(back.settings.subtitles.scale, 1);
  assert.equal(back.settings.backgroundDetail, 'full');
  assert.equal(redo('tree').project.settings.backgroundDetail, 'simple');
});
test('only affected clips are redrawn', () => {
  const a = make(),
    b = structuredClone(a);
  b.scenes[1].background.type = 'space';
  const keys = (p: typeof a) => p.scenes.map((_, i) => clipKey(p, i, 'final', 'e'));
  assert.deepEqual(
    keys(a).map((k, i) => k === keys(b)[i]),
    [true, false, true],
  );
  b.scenes[1] = a.scenes[1];
  b.settings.audio.music = 0;
  assert.deepEqual(keys(a), keys(b));
});
test('whole-video requests are settings; anything about a place is left to Claude', () => {
  for (const q of [
    'Make the stickman more expressive',
    'Make the animation faster',
    'Make the background simpler',
    'Increase the subtitle size',
  ])
    assert.ok(quickEdit(q), q);
  for (const q of [
    'Make the opening hook more dramatic',
    'Add more humor to the first 30 seconds',
    'Replace scene 4 with a better visual analogy',
    'Add a funny reaction after the second explanation',
    'Make the entire video more engaging',
    'Make the subtitles bigger in scene 2',
  ])
    assert.equal(quickEdit(q), null, q);
});
test('greetings and slow openings are rejected', () => {
  const s = (t: string) =>
    ScriptDraft.parse({
      title: 't',
      hooks: [{ text: 'a' }, { text: 'b' }, { text: 'c' }],
      scenes: [
        { purpose: 'hook', lines: [{ text: t }] },
        { purpose: 'ending', lines: [{ text: 'bye' }] },
      ],
    });
  assert.ok(
    lintScript(s('Hello guys, welcome back to my channel.'), planFor(60, 'short')).some((x) => /greeting/.test(x)),
  );
  assert.ok(
    !lintScript(s('Your phone is lying to you.'), planFor(60, 'short')).some((x) =>
      /greeting|opens|first sentence/.test(x),
    ),
  );
});
test('JSON is recovered from chatty replies', () => {
  assert.deepEqual(extractJson('Sure! ```json\n{"a":"}{"}\n``` done'), { a: '}{' });
  assert.throws(() => extractJson('{"a": 1'));
});
test('project ids cannot escape the projects folder', () => {
  assert.throws(() => projectDir('../etc'));
  assert.throws(() => projectDir('a/b'));
});
test('the no-AI director yields drawable scenes', () => {
  const w = { id: 's01', purpose: 'story' as const, visual: '', lines: make().scenes[0].lines };
  const s = normalizeScene(Scene.parse({ ...heuristicVisual(w, 1), lines: w.lines }), Settings.parse({}));
  assert.equal(sceneProblems(s).filter((m) => !/beats/.test(m)).length, 0);
  assert.ok(resolveVideo({ scenes: [s], settings: Settings.parse({}), voices: {} }).seconds > 2);
});
test('line wobble keeps shapes in place', () => {
  const n = [...wobble('M0 0h100v50a10 10 0 0 1-10 10H0z', 1, 2, 3).matchAll(/-?[\d.]+/g)].map((m) => Number(m[0]));
  assert.ok(n.length > 20 && n.every((v) => v > -5 && v < 105));
});
test('ElevenLabs replies become word times (stubbed, not a live call)', async () => {
  process.env.ELEVENLABS_API_KEY = 'x';
  const { elevenSpeech } = await import('../src/voiceover/elevenlabs');
  const real = globalThis.fetch;
  let sent: { url: string; body: Record<string, unknown> } | undefined;
  const chars = [...'Hi there you'];
  globalThis.fetch = (async (u: string, o: RequestInit) => {
    sent = { url: u, body: JSON.parse(String(o.body)) };
    return new Response(
      JSON.stringify({
        audio_base64: 'AAAA',
        alignment: {
          characters: chars,
          character_start_times_seconds: chars.map((_, i) => i / 10),
          character_end_times_seconds: chars.map((_, i) => (i + 1) / 10),
        },
      }),
    );
  }) as typeof fetch;
  try {
    const r = await elevenSpeech('Hi there you', 'voice1', 'excited', 9, {});
    assert.deepEqual(
      r.words?.map((w) => [w.w, w.s]),
      [
        ['Hi', 0],
        ['there', 0.3],
        ['you', 0.9],
      ],
    );
    assert.match(sent!.url, /text-to-speech\/voice1\/with-timestamps/);
    assert.equal((sent!.body.voice_settings as { speed: number }).speed, 1.2);
  } finally {
    globalThis.fetch = real;
  }
});

test("Claude Code is found on Windows, as an .exe or as npm's .cmd", async () => {
  const { findCommand, spawnArgs } = await import('../src/core/platform');
  const env = { Path: 'C:\\Windows;C:\\Users\\A B\\npm', USERPROFILE: 'C:\\Users\\A B' },
    on =
      (...f: string[]) =>
      (x: string) =>
        f.includes(x);
  const cmd = findCommand('claude', 'win32', env, on('C:\\Users\\A B\\npm\\claude.cmd'));
  assert.deepEqual(cmd, { file: 'C:\\Users\\A B\\npm\\claude.cmd', shell: true });
  assert.deepEqual(spawnArgs(cmd, ['--tools', '']).slice(0, 2), [
    '"C:\\Users\\A B\\npm\\claude.cmd"',
    ['"--tools"', '""'],
  ]);
  assert.deepEqual(
    findCommand(
      'claude',
      'win32',
      env,
      on('C:\\Users\\A B\\npm\\claude.cmd', 'C:\\Users\\A B\\.local\\bin\\claude.exe'),
    ),
    { file: 'C:\\Users\\A B\\.local\\bin\\claude.exe', shell: false },
  );
  assert.deepEqual(findCommand('claude', 'linux'), { file: 'claude', shell: false });
});
test('model archives unpack with and without bzip2 support in tar', async () => {
  const { unpack } = await import('../src/core/platform'),
    { execFileSync } = await import('node:child_process'),
    os = await import('node:os');
  const d = fs.mkdtempSync(os.tmpdir() + '/unpack-');
  fs.mkdirSync(d + '/in');
  fs.writeFileSync(d + '/in/a.txt', 'hello'.repeat(9999));
  execFileSync('tar', ['-cjf', 'x.tar.bz2', 'in'], { cwd: d });
  for (const js of [false, true]) {
    const out = `${d}/${js}`;
    fs.mkdirSync(out);
    await unpack(d + '/x.tar.bz2', out, js);
    assert.equal(fs.readFileSync(out + '/in/a.txt', 'utf8').length, 49995);
  }
  assert.ok(!fs.existsSync(d + '/x.tar.bz2.tar'));
  fs.rmSync(d, { recursive: true });
});

/** Something with the loudness of speech. */
const hum = (seconds: number, level = 0.1) =>
  Float32Array.from({ length: seconds * 24000 }, (_, i) => level * Math.sin(i / 20));
test('a voice sample is cut to 15 seconds, and a useless one is refused with a reason', () => {
  const quiet = new Float32Array(24000),
    said = new Float32Array(24000 * 21);
  said.set(quiet);
  said.set(hum(20), 24000);
  const v = pickVoice(said);
  assert.equal(v.length, 15 * 24000);
  assert.ok(
    v.slice(0, 2400).some((x) => Math.abs(x) > 0.03),
    'starts with the voice, not the silence before it',
  );
  assert.throws(() => pickVoice(hum(3)), /3 seconds of speech/);
  assert.throws(() => pickVoice(new Float32Array(24000 * 10)), /almost silent/);
  assert.throws(() => pickVoice(hum(10, 4).map((x) => Math.max(-1, Math.min(1, x)))), /too loud/);
});
test('text is handed to the copied voice in whole sentences', () => {
  assert.deepEqual(speakable('so it stops. "Really?" yes'), ['So it stops. "Really?" yes.']);
  const long = Array.from({ length: 9 }, (_, i) => `Sentence number ${i} is here to take up a little room.`).join(' ');
  const parts = speakable(long);
  assert.ok(parts.length > 1 && parts.every((p) => p.length <= 260 && p.endsWith('.')));
  assert.equal(parts.join(' '), long);
  assert.deepEqual(speakable(' ... '), []);
});
test('a take with missing or extra words scores lower', () => {
  const heard = (s: string) => s.split(' ').map((w, i) => ({ w, s: i * 0.3, e: i * 0.3 + 0.2 }));
  const text = 'You can read a whole page and take in nothing.';
  const good = takeScore(text, heard('you can read a whole page and take in nothing'), 4);
  assert.ok(good > 0.95);
  assert.ok(takeScore(text, heard('you can read'), 4) < 0.6);
  assert.ok(takeScore(text, heard('you can read a whole page and take in nothing oh oh oh oh oh oh'), 4) < good - 0.3);
});
test('a new recording of your voice makes only your narration out of date', async () => {
  const p = make('voices'),
    [s] = p.scenes,
    keep = takeHash(p, s, 'kokoro'),
    wav = path.join(process.env.STUDIO_PROJECTS_DIR!, 'me.wav');
  await assert.rejects(cloneSpeech('Hello.', 1), /no copy of your voice/);
  await writeWav(wav, hum(8), 24000);
  await saveMyVoice(wav);
  await assert.rejects(cloneSpeech('Hello.', 1), /not installed/);
  assert.equal(takeHash(p, s, 'kokoro'), keep);
  p.settings.voice.narrator = MY_VOICE;
  const first = takeHash(p, s, 'kokoro');
  await writeWav(wav, hum(9), 24000);
  await saveMyVoice(wav);
  assert.notEqual(takeHash(p, s, 'kokoro'), first);
});

test('a lifelike narrator says neighbouring lines together, and stops at pauses and other speakers', async () => {
  const { passages } = await import('../src/voiceover/index'),
    { direction, groups, mostSounds } = await import('../src/voiceover/actor');
  const line = (speaker: string, text: string, pause = 0) => ({ speaker, text, pause, emotion: 'neutral' as const }),
    scene = {
      lines: [
        line('narrator', 'One.'),
        line('narrator', 'Two.', 0.6),
        line('narrator', 'Three.'),
        line('sam', 'Four.'),
        line('narrator', 'Five.'),
        line('narrator', 'Six.'),
      ],
    } as never,
    by = (narrator: string) => ({ settings: { voice: { narrator } } }) as never;
  assert.deepEqual(passages(by('Aiden'), scene), [[0, 1], [2], [3], [4, 5]]);
  assert.equal(passages(by('michael'), scene).length, 6);
  assert.equal(direction(['curious', 'playful']), direction(['neutral']), 'feelings make the narrator overact');
  assert.match(direction(['whisper', 'whisper']), /whisper/);
  assert.doesNotMatch(direction(['whisper', 'warm']), /whisper/);
  assert.deepEqual(
    groups([{ text: 'aaa' }, { text: 'a' }, { text: 'aa' }], 2).map((g) => g.map((x) => x.text.length)),
    [[1, 2], [3]],
  );
  assert.ok(mostSounds('one two three') > 12.5 * 4);
});

test('sound effects stay sparse: small movements are silent and the rest are spaced out', async () => {
  const { planSounds } = await import('../src/audio/plan');
  const move = (t: number, what: string) => ({ t, target: 'sam', do: what }),
    scene = (events: unknown[], sfx: unknown[] = []) =>
      ({
        sfx,
        events,
        chars: { sam: { enter: 'pop', appear: 0 } },
        props: {},
        texts: [],
        diagrams: [],
        transitionOut: 'cut',
        frames: 300,
        fps: 30,
      }) as never;
  assert.deepEqual(planSounds(scene([move(1, 'type'), move(2, 'say'), move(3, 'move'), move(4, 'surprised')])), []);
  const many = planSounds(scene([move(1, 'fall'), move(2, 'jump'), move(3, 'clap'), move(6, 'jump')]));
  assert.deepEqual(
    many.map((c) => c.sound),
    ['thud', 'boing'],
  );
  const asked = planSounds(scene([move(1, 'fall')], [{ t: 1.5, sound: 'fail', volume: 1 }]));
  assert.deepEqual(
    asked.map((c) => c.sound),
    ['fail'],
  );
});

test('a finished video is out of date once its music changes, and old soundtracks are cleared', async () => {
  const { contentKey } = await import('../src/render'),
    { soundtrackKey } = await import('../src/audio/mix'),
    p = make('music-test'),
    music = projectDir(p.id, 'music.mp3');
  fs.mkdirSync(projectDir(p.id), { recursive: true });
  const before = contentKey(p, 'x'),
    sound = soundtrackKey(p);
  fs.writeFileSync(music, 'la la');
  assert.notEqual(contentKey(p, 'x'), before);
  assert.notEqual(soundtrackKey(p), sound);
});
test('takes of slow voices are kept, then cleared after a month', async () => {
  const { keepTake, readTake, takeFile, tidyTakes } = await import('../src/voiceover/takes'),
    file = takeFile(['test', 1]);
  keepTake(file, Float32Array.of(0.5, -0.25));
  assert.deepEqual([...readTake(file)], [0.5, -0.25]);
  tidyTakes();
  assert.ok(fs.existsSync(file));
  tidyTakes(Date.now() + 31 * 864e5);
  assert.ok(!fs.existsSync(file));
});
test('saying a scene differently asks for a new take, and changes nothing else', async () => {
  const { sayAgain, withLines } = await import('../src/video-editor/manual'),
    p = make('again'),
    keep = takeHash(p, p.scenes[1], 'kokoro'),
    was = takeHash(p, p.scenes[0], 'kokoro'),
    words = JSON.stringify(p.scenes[0].lines);
  sayAgain(p, p.scenes[0].id);
  assert.notEqual(takeHash(p, p.scenes[0], 'kokoro'), was);
  assert.equal(takeHash(p, p.scenes[1], 'kokoro'), keep);
  assert.equal(JSON.stringify(p.scenes[0].lines), words);
  // Removing a line leaves the pauses of the others with their own words.
  const s = structuredClone(p.scenes[0]);
  s.lines = ['One.', 'Two.', 'Three.'].map((text, i) => ({ speaker: 'narrator', text, emotion: 'neutral', pause: i }));
  assert.deepEqual(
    withLines(s, [s.lines[0], s.lines[2]]).lines.map((l) => l.pause),
    [0, 2],
  );
});

test('a transcript is compared with the script by sound, not by exact spelling', async () => {
  const { missingWords } = await import('../src/voiceover/align');
  assert.deepEqual(missingWords('His shoes are still in the box.', 'his shoes are still in the box'), []);
  assert.deepEqual(missingWords('The colour is bright.', 'the color is'), ['bright']);
});

test('unusable answers are forgotten, so a resumed video asks again', async () => {
  const { withJob } = await import('../src/core/job');
  const { askJson, UnusableReply, resetBrain } = await import('../src/scriptwriter/llm');
  const { config } = await import('../src/core/config');
  const { z } = await import('zod');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-replies-')),
    bin = path.join(dir, 'claude.mjs'),
    kept = path.join(dir, 'replies'),
    before = { ...config.llm };
  fs.writeFileSync(
    bin,
    `#!/usr/bin/env node\nif (process.argv.includes('--version')) process.exit(0);\nprocess.stdin.resume().on('end', () => console.log(JSON.stringify({ result: process.env.FAKE_REPLY })));\n`,
    { mode: 0o755 },
  );
  if (process.platform === 'win32') return fs.rmSync(dir, { recursive: true, force: true });
  Object.assign(config.llm, { provider: 'claude-code', claudeBin: bin });
  resetBrain();
  const question = () =>
    withJob({ replies: kept }, () => askJson(z.object({ n: z.number() }), { system: 's', prompt: 'p' }));
  try {
    process.env.FAKE_REPLY = 'no idea';
    await assert.rejects(question(), UnusableReply);
    assert.deepEqual(fs.readdirSync(kept), []);
    process.env.FAKE_REPLY = '{"n": 3}';
    assert.equal((await question()).n, 3);
    process.env.FAKE_REPLY = 'not asked again';
    assert.equal((await question()).n, 3);
  } finally {
    delete process.env.FAKE_REPLY;
    Object.assign(config.llm, before);
    resetBrain();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
test('a zoom never leaves half a face in the picture when a small shift avoids it', () => {
  const s = Scene.parse({
    id: 's01',
    lines: [{ text: 'one two three four five six seven eight nine ten' }],
    characters: [
      { id: 'a', cast: 'stix', x: 50 },
      { id: 'b', cast: 'stix', x: 78 },
    ],
    timeline: [{ at: '10%', target: 'camera', do: 'zoom', to: 'a', amount: 1.5 }],
  });
  const R = resolveScene(s, Settings.parse({}), undefined, { index: 0, total: 1 }),
    t = R.duration - 0.2,
    cam = cameraAt(R, t),
    b = charState(R, 'b', t),
    r = b.sk.headR * b.scale,
    edge = cam.cx + R.stage.W / 2 / cam.z;
  assert.ok(cam.z > 1.05, 'it still zooms');
  assert.ok(edge >= b.x + r * 0.9 || edge <= b.x - r * 0.9, `the edge at ${edge} cuts the face at ${b.x}`);
});
test('a chart arrives shortly before its first bar instead of standing empty', () => {
  const s = Scene.parse({
    id: 's01',
    lines: [{ text: 'one two three four five six seven eight nine ten' }],
    diagrams: [{ id: 'd', type: 'bars', enter: '0%', items: [{ label: 'x', value: 3, at: '80%' }] }],
  });
  const d = resolveScene(s, Settings.parse({}), undefined, { index: 0, total: 1 }).diagrams[0];
  assert.ok(Math.abs(d.itemT[0] - 0.6 - d.t) < 1e-6);
});

test('an action of no length does not break the picture', () => {
  const s = Scene.parse({
    id: 's01',
    lines: [{ text: 'one two three four five six' }],
    characters: [{ id: 'a', cast: 'stix' }],
    props: [{ id: 'p', type: 'box' }],
    timeline: ['camera zoom', 'p shake', 'p spin', 'p grow', 'a jump'].map((q) => ({
      at: '20%',
      target: q.split(' ')[0],
      do: q.split(' ')[1],
      dur: 0,
    })),
  });
  const R = resolveScene(s, Settings.parse({}), undefined, { index: 0, total: 1 });
  for (const e of [...R.camera, ...R.props.p.events])
    for (const t of [e.t, e.t + 0.01]) {
      assert.ok(Object.values(cameraAt(R, t)).every(Number.isFinite));
      assert.ok(Object.values(propState(R, 'p', t)).every((v) => typeof v !== 'number' || Number.isFinite(v)));
    }
});

test('with a lifelike narrator every character has a voice of its own', async () => {
  const { castActor } = await import('../src/voiceover/actor');
  for (const narrator of ['Aiden', 'ryan']) {
    const used = Object.values(cat.CAST).map((c) => castActor(c.voice, narrator, ['neutral']).voice);
    assert.equal(new Set([...used, narrator.toLowerCase()]).size, used.length + 1);
  }
});
test('a number written in digits counts as said', async () => {
  const { missingWords } = await import('../src/voiceover/align');
  assert.deepEqual(missingWords('I walked forty-nine miles.', 'I walked 49 miles.'), []);
  assert.deepEqual(missingWords('I walked forty-nine miles.', 'I walked miles.'), ['fortynine']);
});
test('long silences are trimmed without touching the voice', async () => {
  const { trimPauses } = await import('../src/audio/pcm');
  const rate = 24000,
    tone = (seconds: number) =>
      Float32Array.from({ length: seconds * rate }, (_, i) => 0.3 * Math.sin((i / rate) * 2 * Math.PI * 200)),
    clip = (gap: number) => Float32Array.from([...tone(1), ...new Float32Array(gap * rate), ...tone(1)]);
  assert.equal(trimPauses(clip(0.3), rate).length, clip(0.3).length, 'a short pause stays as it is');
  const out = trimPauses(clip(1), rate);
  assert.ok(Math.abs(out.length / rate - 2.42) < 0.03, `${out.length / rate} s`);
  assert.deepEqual(out.slice(0, rate), tone(1), 'the first words are untouched');
  assert.deepEqual(out.slice(-rate), tone(1), 'and so are the next ones');
});
test('a lifelike narrator gets a shorter script instead of being sped up', () => {
  assert.ok(planFor(60, 'short', 'Aiden').words < planFor(60, 'short').words);
});
