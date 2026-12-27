/** The whole workflow through the dashboard's web service, with a stand-in for Claude and no voice installed. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import fs from 'node:fs';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio app ')),
  fake = fileURLToPath(new URL('./fake-claude.mjs', import.meta.url)),
  windows = process.platform === 'win32',
  bin = path.join(dir, windows ? 'claude.cmd' : 'claude');
// The same kind of file npm installs on each system, in a folder with a space in its name.
fs.writeFileSync(
  bin,
  windows ? `@"${process.execPath}" "${fake}" %*\r\n` : `#!/bin/sh\nexec "${process.execPath}" "${fake}" "$@"\n`,
  { mode: 0o755 },
);
Object.assign(process.env, {
  STUDIO_PROJECTS_DIR: path.join(dir, 'projects'),
  STUDIO_RENDERS_DIR: path.join(dir, 'renders'),
  STUDIO_MODELS_DIR: path.join(dir, 'models'),
  STUDIO_STYLE_DIR: path.join(dir, 'my-style'),
  STUDIO_LLM: 'claude-code',
  CLAUDE_BIN: bin,
  FAKE_CLAUDE_DIR: dir,
});
for (const k of ['ANTHROPIC_API_KEY', 'ELEVENLABS_API_KEY']) delete process.env[k];
// The internet, as far as these tests know.
const feed = `<?xml version="1.0"?><rss xmlns:ht="https://trends.google.com/trending/rss"><channel><item><title>solar eclipse</title><ht:approx_traffic>10000+</ht:approx_traffic><pubDate>today</pubDate><ht:news_item><ht:news_item_title>Sun &amp; moon</ht:news_item_title><ht:news_item_url>https://good.test/news</ht:news_item_url></ht:news_item></item></channel></rss>`;
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  if (url.hostname === 'localhost') return realFetch(input, init);
  if (url.hostname === 'trends.google.com') return new Response(feed);
  if (url.hostname === 'suggestqueries.google.com')
    return new Response(JSON.stringify([url.searchParams.get('q'), ['why is chatgpt wrong', 'chatgpt mistakes']]));
  if (url.hostname === 'proof.test')
    return new Response(
      `${'The page begins with a long introduction about machines. '.repeat(10)}They are confidently giving wrong\nanswers instead of acknowl-\nedging doubt. The model does not look anything up, it predicts.`,
      { headers: { 'content-type': 'text/plain' } },
    );
  return new Response('', { status: url.hostname === 'gone.test' ? 404 : 200 });
};
const { createApp } = await import('../src/dashboard/app');
const { withLines } = await import('../src/video-editor/manual');
const { chapterList, youtubeDetails } = await import('../src/storytelling/youtube');
const { updateEnvText, saveEnv } = await import('../src/setup/env');
const { readVoices } = await import('../src/voiceover/elevenlabs');
const { sceneProblems } = await import('../src/scene-generator');
const { loadProject, saveProject } = await import('../src/core/store');
const { fitTags, fitHashtags, packagingProblems } = await import('../src/storytelling/packaging');
const { claimsToBeExpert, rambling, lintScript, planFor } = await import('../src/storytelling/structure');
const { passages } = await import('../src/storytelling/guide');
const { AGES, audienceNote } = await import('../src/storytelling/audience');
const { reading, firstTest } = await import('../src/storytelling/results');
const { htmlText } = await import('../src/research');
const { onPage, relevant } = await import('../src/research/evidence');
const { overlooked, weakScenes } = await import('../src/storytelling/review');
const { ownerCheck, sourceTable } = await import('../src/storytelling/check');
const { pitchProblems } = await import('../src/research/pitch');
const { closeBrowser } = await import('../src/render/engine');

let server: Server, base: string;
const { app, jobs } = createApp();
before(
  () =>
    new Promise<void>(
      (done) =>
        (server = app.listen(0, '127.0.0.1', () => {
          base = `http://localhost:${(server.address() as AddressInfo).port}`;
          done();
        })),
    ),
);
after(async () => {
  await closeBrowser();
  server.closeAllConnections();
  server.close();
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
});
async function call<T = any>(
  method: string,
  url: string,
  body?: unknown,
): Promise<T & { error?: string; code: number }> {
  const form = body instanceof FormData;
  const r = await fetch(base + url, {
    method,
    headers: form || body === undefined ? undefined : { 'content-type': 'application/json' },
    body: form ? body : JSON.stringify(body),
  });
  const j = await r.json();
  return Array.isArray(j) ? (j as T & { code: number }) : { ...j, code: r.status };
}
const finished = async () => {
  while (jobs.running) await new Promise((r) => setTimeout(r, 25));
  return jobs.current!;
};
const calls = () => fs.readFileSync(path.join(dir, 'calls.txt'), 'utf8').trim().split('\n');
const control = (name: string, on: boolean) =>
  on ? fs.writeFileSync(path.join(dir, name), '') : fs.rmSync(path.join(dir, name), { force: true });
const topic = (text: string) => {
  const d = new FormData();
  for (const [k, v] of Object.entries({ topic: text, format: 'short', duration: '60' })) d.append(k, v);
  return d;
};
test('a voice is only copied after its owner agrees, and can be deleted', async () => {
  const form = (mine: string) => {
    const d = new FormData();
    d.append('mine', mine);
    d.append('file', new Blob(['not sound']), 'me.webm');
    return d;
  };
  assert.match((await call('POST', '/api/my-voice', form(''))).error!, /your own voice/);
  assert.deepEqual((await call<any>('GET', '/api/status')).myVoice, { ready: false, installed: false });
  await call('POST', '/api/my-voice', form('yes'));
  assert.equal((await finished()).state, 'failed');
  assert.ok(!fs.existsSync(path.join(dir, 'my-style', 'my-voice.f32')));
  assert.equal((await call<any>('DELETE', '/api/my-voice')).myVoice.ready, false);
});
const id = 'why-chatgpt-sounds-so-sure-when-it-s-wrong';

test('a failed video is kept, and carrying on does not repeat what Claude already wrote', async () => {
  control('fail-scenes', true);
  await call('POST', '/api/create', topic('Explain how ChatGPT actually works.'));
  assert.equal((await finished()).state, 'failed');
  assert.match(jobs.current!.message!, /usage limit reached/);
  assert.deepEqual(await call('GET', '/api/projects'), []);
  const [draft] = await call<any>('GET', '/api/drafts');
  assert.match(draft.error, /usage limit/);
  control('fail-scenes', false);
  const before = calls().filter((k) => k === 'research' || k === 'script').length;
  await call('POST', `/api/drafts/${draft.id}/resume`, { render: false });
  assert.equal((await finished()).state, 'done');
  assert.equal(calls().filter((k) => k === 'research' || k === 'script').length, before);
  assert.equal((await call('GET', `/api/projects/${id}`)).thumbs.length, 6);
  const v = await call('GET', `/api/projects/${id}`);
  assert.equal(v.project.scenes.length, 9);
  assert.equal(Object.keys(v.project.voices).length, 9);
  assert.deepEqual(await call('GET', '/api/drafts'), []);
});
const heard = (kind: string) => fs.readFileSync(path.join(dir, `last-${kind}.txt`), 'utf8');
test('titles, tags and hashtags are written from real searches and tidied', () => {
  assert.match(heard('packaging'), /- why is chatgpt wrong/);
  const { script } = loadProject(id);
  assert.equal(script.title, 'Why ChatGPT Sounds Right When It Is Wrong');
  assert.equal(script.altTitles.length, 2);
  assert.deepEqual(script.tags, ['chatgpt', 'why chatgpt is wrong', 'ai']);
  assert.deepEqual(script.hashtags, ['#ChatGPT', '#AIexplained', '#ai']);
  assert.match(youtubeDetails(loadProject(id)).description, /#ChatGPT #AIexplained #ai/);
});
test('the creator\u2019s rules, voice, age group and own take reach the writer', async () => {
  assert.match((await call('GET', '/api/style')).rules, /Never mislead to get a click/);
  await call('PUT', '/api/style', { rules: 'Always mention a duck.' });
  const learn = new FormData();
  learn.append('text', 'too short');
  await call('POST', '/api/style/learn', learn);
  assert.match((await finished()).message!, /at least 300/);
  learn.set('text', `I have never trusted a duck. ${'It rained again today, as it does. '.repeat(60)}`);
  await call('POST', '/api/style/learn', learn);
  assert.equal((await finished()).state, 'done');
  const { voice, rules, ownRules } = await call('GET', '/api/style');
  assert.match(voice, /never trusted a duck/);
  assert.doesNotMatch(voice, /made up by the model/);
  assert.deepEqual([rules, ownRules], ['Always mention a duck.', true]);
  const d = topic('Ducks');
  d.append('age', 'kids');
  d.append('take', 'Ducks are spies.');
  control('fail-script', true);
  await call('POST', '/api/create', d);
  await finished();
  control('fail-script', false);
  for (const part of [
    /Always mention a duck/,
    /Grumpy and exact/,
    /Kids \(6-12\)/,
    /no swearing at all/,
    /Ducks are spies/,
  ])
    assert.match(heard('script'), part);
  for (const x of await call<any[]>('GET', '/api/drafts')) await call('DELETE', `/api/drafts/${x.id}`);
  await call('PUT', '/api/style', { voice: '' });
  assert.equal((await call('DELETE', '/api/style/rules')).ownRules, false);
  assert.equal((await call('GET', '/api/style')).voice, '');
  assert.equal((await call('PUT', '/api/style', { rules: 'x'.repeat(20_000) })).code, 400);
});
test('ideas come with evidence, and dead or unsafe links are dropped', async () => {
  assert.equal((await call('POST', '/api/ideas', { country: 'XX' })).code, 400);
  await call('POST', '/api/ideas', { niche: 'space', country: 'NP', age: 'teens' });
  assert.equal((await finished()).state, 'done');
  assert.match(heard('ideas'), /solar eclipse \(10000\+ searches, today\): Sun & moon https:\/\/good\.test\/news/);
  const list = await call('GET', '/api/ideas');
  assert.equal(list.request.country, 'NP');
  assert.deepEqual(list.ideas[0].evidence, [{ title: 'ok', url: 'https://good.test/a' }]);
  assert.deepEqual(
    list.ideas.map((i: any) => i.timing),
    ['now', 'evergreen', 'evergreen'],
  );
  assert.equal((await call<any[]>('GET', '/api/projects')).length, 1);
});
test('a video starts with a pitch, and nothing is made until the owner chooses', async () => {
  const before = calls().length;
  assert.equal((await call('POST', '/api/pitch/build', { angle: 0 })).code, 200);
  assert.match((await finished()).message!, /no pitch to choose/);
  const d = topic('Robots');
  d.set('format', 'long');
  await call('POST', '/api/pitch', d);
  assert.equal((await finished()).state, 'done');
  assert.deepEqual(calls().slice(before), ['research', 'pitch']);
  assert.match(heard('pitch'), /EARLIER VIDEOS[^]*Why ChatGPT Sounds Right/);
  assert.match(heard('pitch'), /no results yet/);
  const pitch = await call('GET', '/api/pitch');
  assert.equal(pitch.angles.length, 3);
  assert.equal(pitch.titles.length, 5);
  assert.ok(pitch.sources.length > 0);
  assert.equal(pitch.research, undefined);
  assert.equal((await call('POST', '/api/pitch/build', { angle: 7 })).code, 200);
  assert.equal((await finished()).state, 'failed');
  assert.ok(await call('GET', '/api/pitch'), 'a wrong choice must not lose the pitch');

  await call('POST', '/api/pitch/build', { angle: 2, title: 'My Own Title', render: false });
  const job = await finished();
  assert.equal(job.state, 'done');
  assert.equal(
    calls().filter((k) => k === 'research').length,
    calls()
      .slice(0, before)
      .filter((k) => k === 'research').length + 1,
  );
  assert.match(
    heard('script'),
    /Mystery or experiment story[^]*The mystery angle\.[^]*What does mystery answer\?[^]*My Own Title/,
  );
  const v = await call('GET', `/api/projects/${job.projectId}`),
    p = v.project;
  assert.equal(p.script.title, 'My Own Title');
  assert.equal(p.script.altTitles.length, 2);
  assert.equal(p.shorts.length, 2);
  // Repairs are used only when they do not break a rule.
  assert.match(p.scenes[1].lines[0].text, /never seen/);
  assert.doesNotMatch(JSON.stringify(p.scenes[2].lines), /doctor/);
  assert.deepEqual(
    p.checks.map((c: any) => c.state),
    ['pass', 'look', 'pass', 'pass', 'fixed', 'pass', 'look', 'pass', 'pass'],
  );
  const doc = fs.readFileSync(path.join(dir, 'projects', p.id, 'script.md'), 'utf8');
  assert.deepEqual(
    [...doc.matchAll(/^## (\d)\. (.*)$/gm)].map((m) => m[2]),
    [
      'Title',
      'Thumbnail',
      'Core question and short answer',
      'Hook',
      'Script',
      'Description',
      'Shorts',
      'Sources',
      'Owner check',
    ],
  );
  assert.match(doc, /\| 0:00 \|/);

  await call('POST', `/api/projects/${p.id}/shorts/5`, {});
  assert.match((await finished()).message!, /does not exist/);
  await call('DELETE', `/api/projects/${p.id}`);
});
test('channel settings reach the writer, and empty ones are named', async () => {
  const { channel } = await call('GET', '/api/status');
  assert.deepEqual(channel.missing, ['channel name', 'audience', 'character name', 'character personality']);
  assert.match(heard('script'), /neutral narrator with no name/);
  await call('PUT', '/api/style', {
    channel: { name: 'Odd Minds', host: 'zoe', hostName: 'Mira', personality: 'clumsy' },
  });
  assert.deepEqual((await call('GET', '/api/status')).channel.missing, ['audience']);
  assert.equal((await call('PUT', '/api/style', { channel: { host: 'mickey' } })).code, 400);
  const { creatorGuide } = await import('../src/storytelling/guide');
  assert.match(creatorGuide(), /Odd Minds[^]*cast id "zoe", called Mira/);
  const { directorSystem } = await import('../src/scene-generator/prompt');
  assert.match(directorSystem('long'), /main character is "zoe"/);
  fs.rmSync(path.join(dir, 'my-style', 'channel.json'));
});
test('claims without a real source are marked for the owner', () => {
  const p = loadProject(id);
  p.research!.facts = [
    {
      text: 'a',
      confidence: 'web',
      source: 'https://good.test/a',
      authors: 'Killingsworth and Gilbert',
      year: '2010',
      limits: 'an app sample',
      measured: 'x',
    },
    {
      text: 'b',
      confidence: 'general-knowledge',
      source: undefined,
      authors: undefined,
      year: undefined,
      limits: undefined,
      measured: undefined,
    },
  ];
  p.scenes = p.scenes.slice(0, 1);
  p.review = undefined;
  p.scenes[0].claims = [
    { text: 'one', kind: 'verified', fact: 'F1', source: undefined },
    { text: 'two', kind: 'verified', fact: 'F2', source: undefined },
    { text: 'three', kind: 'verified', fact: 'F9', source: undefined },
    { text: 'four', kind: 'analogy', fact: undefined, source: undefined },
  ];
  assert.deepEqual(
    sourceTable(p).map((c) => [c.claim, c.verified, c.study, c.limits]),
    [
      ['one', true, 'Killingsworth and Gilbert, 2010', 'an app sample'],
      ['two', false, '', ''],
      ['three', false, '', ''],
    ],
  );
  const list = ownerCheck(p).join('\n');
  assert.equal(list.match(/\[UNVERIFIED\]/g)!.length, 2);
  assert.match(list, /current rules on AI disclosure/);
  const { description } = youtubeDetails(p);
  assert.match(description, /Sources\nKillingsworth and Gilbert, 2010: https:\/\/good\.test\/a$/);
});
test('a quote only counts when it is really on the page', () => {
  const page =
    'Participants who told no one worked for forty-\nfive minutes, \u201con average\u201d, before they stopped.';
  assert.ok(onPage(page, 'told no one worked for forty-five minutes, "on average"'));
  assert.ok(onPage(page, 'Participants who told no one ... before they stopped'));
  assert.ok(!onPage(page, 'told no one worked for thirty-three minutes, on average'));
  assert.ok(!onPage(page, 'Participants who told no one ... and then went home'));
  assert.ok(!onPage(page, 'on average'), 'a few words prove nothing');
  assert.ok(!onPage(page, ''));
  const long = `${'Nothing to see here. '.repeat(300)}The runners finished in 2014.${' More of nothing.'.repeat(300)}`;
  assert.match(relevant(long, ['Runners finished a race in 2014'], 2400), /runners finished in 2014/);
  assert.ok(relevant(long, ['x'], 2400).length < 2600);
});
test('the text under a slide show is read too, but not the menu of a normal article', () => {
  const p = (n: number, t: string) => `<p>${`${t} `.repeat(n)}</p>`,
    page = (main: string, rest: string) =>
      htmlText(
        `<html><head><title>T</title></head><body><nav>MENU</nav><article>${main}</article>${rest}</body></html>`,
      ).text;
  const intro = p(12, 'This talk is about plans, and about people who notice them.');
  const slides = `<ol>${'<li>Slide text with M = 41.52 min.</li>'.repeat(300)}</ol><script>CODE</script>`;
  assert.match(page(intro, slides), /41\.52/);
  assert.doesNotMatch(page(intro, slides), /MENU|CODE/);
  assert.doesNotMatch(
    page(p(150, 'A long article about plans, and about people.'), '<ul><li>RELATED</li></ul>'),
    /RELATED/,
  );
});
test('nobody claims to be an expert, but experts may be mentioned', () => {
  const says = (text: string) =>
    claimsToBeExpert([{ lines: [{ speaker: 'narrator', text, emotion: 'neutral', pause: 0 }] }]).length;
  assert.equal(says('Stay tuned. As a doctor, let me explain.'), 1);
  assert.equal(says("Trust me, I'm a scientist."), 1);
  assert.equal(says('He was introduced as an expert from the business school.'), 0);
});
test('a figure the checker skipped is noticed, and dull stretches are found', () => {
  const line = (text: string) => ({ lines: [{ speaker: 'narrator', text, emotion: 'neutral' as const, pause: 0 }] });
  const scenes = [line('Ninety percent of 40 people agreed.'), line('One dog barked.')];
  assert.equal(overlooked(scenes, [{ scene: 1, says: '40 people' }]).length, 2);
  assert.deepEqual(overlooked(scenes, [{ scene: 1, says: 'ninety percent of 40' }]), []);
  const seen = (pulls: number[], lost = -1) =>
    pulls.map((pull, i) => ({ scene: `s${i}`, pull, why: '', lost: i === lost ? 'who?' : '', words: '' }));
  const weak = (...a: Parameters<typeof seen>) => weakScenes(seen(...a)).map((s) => s.scene);
  assert.deepEqual(weak([5, 3, 3, 4, 3, 3]), []);
  assert.deepEqual(weak([3, 3, 3, 3, 4, 2]), ['s2', 's5']);
  assert.deepEqual(weak([5, 5], 1), ['s1']);
});
test('a script is checked against its sources without changing it, and only better scenes are kept', async () => {
  const p = structuredClone(loadProject(id)),
    say = (i: number, text: string) =>
      (p.scenes[i].lines = [{ speaker: 'narrator', text, emotion: 'neutral', pause: 0 }]);
  p.research!.facts = [
    { ...p.research!.facts[0], text: 'It is confidently wrong.', source: 'https://proof.test/page', confidence: 'web' },
  ];
  say(1, 'This FALSE thing is told as if it were true, and Stix believes every word of it.');
  say(4, 'This is a DULL line about how the machine picks the next word of its answer.');
  say(6, 'This is a REPEATED and DULL line that says the same thing for the third time.');
  const after = p.scenes[7].id;
  p.script.chapters = [{ title: 'Seven', scene: p.scenes[6].id }];
  saveProject(p);
  await call('POST', `/api/projects/${id}/review`, {});
  assert.equal((await finished()).state, 'done');
  let v = await call('GET', `/api/projects/${id}`);
  assert.deepEqual(v.project.scenes, p.scenes);
  const state = (n: number) => v.review.facts.find((f: any) => f.n === n);
  assert.equal(state(1).state, 'confirmed');
  assert.equal(state(2).state, 'problem');
  assert.equal(state(3).link, 'https://proof.test/a', 'an invented quote is dropped and proof is looked up');
  assert.equal(state(4).state, 'common');
  assert.deepEqual(
    v.review.weak.map((s: any) => s.n),
    [5, 7],
  );
  assert.match(v.ownerCheck[0], /^\[FACT\] Scene 2: .*no such thing/);
  assert.match(heard('facts'), /<page id="P1"[^>]*>[^]*confidently giving wrong/);
  assert.doesNotMatch(heard('viewer'), /proof\.test|confidently wrong/, 'the viewer must not know the research');

  const checks = () => calls().filter((k) => k === 'facts').length,
    before = checks();
  await call('POST', `/api/projects/${id}/review`, { fix: true });
  assert.equal((await finished()).state, 'done');
  v = await call('GET', `/api/projects/${id}`);
  assert.match(v.project.scenes[1].lines[0].text, /bets on the next one/);
  assert.match(v.project.scenes[4].lines[0].text, /This is a DULL/, 'a rewrite that is no better is not kept');
  assert.equal(v.review.problems, 0);
  assert.equal(v.review.fixed, 2);
  assert.equal(v.project.scenes.length, 8, 'a scene that says it all again is cut');
  assert.equal(v.project.scenes[6].id, after);
  assert.equal(v.project.script.chapters[0].scene, after);
  assert.deepEqual(v.review.changed, []);
  assert.equal(v.project.scenes[2].props.length, p.scenes[2].props.length);
  // One check of the new words, asked twice because of the invented quote. A dull scene gets one try, so no second round.
  assert.equal(checks() - before, 2);
  await call('POST', `/api/projects/${id}/undo`, {});
  assert.equal((await call('GET', `/api/projects/${id}`)).project.scenes.length, 9);
});
test('an edit cannot keep an old source for new words', async () => {
  await call('POST', `/api/projects/${id}/edit`, { text: 'Make scene 2 stranger' });
  assert.equal((await finished()).state, 'done');
  assert.match(heard('edit'), /\nF1 \[/);
  const v = await call('GET', `/api/projects/${id}`);
  assert.equal(v.project.scenes[1].claims.length, 1);
  assert.ok(v.ownerCheck.includes('[UNVERIFIED] Scene 2: Half of all birthdays are invented.'));
  await call('POST', `/api/projects/${id}/undo`, {});
});
test('YouTube numbers are only judged against enough similar videos', async () => {
  const row = (id: string, ctr: number | null, at30: number | null, viewed: number | null, seconds = 480) => ({
    id,
    format: 'long' as const,
    seconds,
    ctr,
    at30,
    viewed,
  });
  const usual = ['a', 'b', 'c'].map((x) => row(x, 5, 60, 30));
  assert.match(reading(row('x', 2, 60, 30), usual.slice(0, 2)), /Too early/);
  assert.match(reading(row('x', 2, 60, 30, 60), usual), /Too early/);
  assert.match(reading(row('x', 2, 60, 30), usual), /title or thumbnail/);
  assert.match(reading(row('x', 6, 30, 15), usual), /^Good clicks, but a big early drop/);
  assert.match(reading(row('x', 5, 60, 15), usual), /left in the middle/);
  assert.match(reading(row('x', 5, 60, 30), usual), /In line/);
  assert.equal(reading(row('x', null, null, null), usual), '');
  assert.equal((await call('PUT', `/api/results/${id}`, { ctr: 140 })).code, 400);
  const { rows } = await call('PUT', `/api/results/${id}`, { ctr: 4.5, lesson: 'Shorter hook' });
  assert.equal(rows.find((r: any) => r.id === id).ctr, 4.5);
  const made = (approach: any, k = 480) => ({ ...rows[0], approach, seconds: k, format: 'long', host: 'stix' });
  assert.equal(firstTest([made('myth'), made('myth'), made('myth'), made('why'), made('why', 60)]).made, 3);
});
test('the retention rules of the guide are enforced', () => {
  const plan = planFor(60, 'short'),
    good = loadProject(id),
    script = (change: (s: typeof good) => void) => {
      const p = structuredClone(good);
      change(p);
      return lintScript({ ...p.script, scenes: p.scenes } as never, plan, 99).join('\n');
    };
  assert.equal(
    script(() => {}),
    '',
  );
  assert.match(
    script((p) => (p.scenes[1].purpose = 'payoff')),
    /given away in the opening/,
  );
  assert.match(
    script((p) => (p.scenes[4].lines[0].text += ' Trust me, I am a trained psychologist.')),
    /claim to be an expert/,
  );
  assert.match(
    script((p) => p.scenes.slice(-2).forEach((s) => (s.lines[0].text += ' Subscribe.'))),
    /at most once/,
  );
  const long = { ...good.script, scenes: good.scenes } as never;
  assert.match(lintScript(long, planFor(480, 'long'), 99).join('\n'), /Around the middle/);
  const angles = [1, 2, 3].map((n) => ({ approach: 'why' as const, angle: 'a', question: `${n}` }));
  assert.match(
    pitchProblems({ angles, best: 0, why: '', titles: ['Why Your A', 'Why Your B', 'Why Your C', 'D', 'E'] }).join(),
    /start with the same words/,
  );
});
test('rambling is caught, good scripts are left alone', () => {
  const say = (...t: string[]) => [
    { lines: t.map((text) => ({ speaker: 'narrator', text, emotion: 'neutral' as const, pause: 0 })) },
  ];
  assert.equal(rambling(say('But first, let us talk about pans.')).length, 1);
  assert.equal(rambling(say('Stay tuned for the recipe.', 'Salt makes bread taste better.')).length, 1);
  const line = 'Your brain burns twenty watts of power every single second.';
  assert.match(rambling(say(line, 'Every single second, your brain burns twenty watts of power!'))[0], /repeats/);
  assert.equal(rambling(say('Every second your brain burns twenty watts of power.'), say(line)).length, 1);
  assert.deepEqual(rambling(loadProject(id).scenes), []);
  const late = structuredClone(loadProject(id));
  for (const s of late.scenes.slice(0, 7)) s.purpose = 'story';
  const script = { ...late.script, scenes: late.scenes } as never;
  assert.ok(lintScript(script, planFor(60, 'short')).some((p) => /first real answer/.test(p)));
});
test('upload details stay inside YouTube\u2019s limits', () => {
  const tags = fitTags(Array.from({ length: 80 }, (_, i) => `long tag number ${i}`));
  assert.ok(tags.map((t) => `"${t}"`).join(',').length <= 500);
  assert.deepEqual(fitHashtags(['#a b', 'नेपाल', '!!', 'c', 'd']), ['#ab', '#नेपाल', '#c']);
  const bad = {
    titles: ['x'.repeat(90), 'WHY THIS WORKS', 'why this works'],
    description: `${'y'.repeat(200)} #tag`,
    tags: ['a'],
    hashtags: [],
    shorts: [],
  };
  assert.equal(packagingProblems(bad).length, 5);
  assert.ok(passages('a'.repeat(700_000)).length < 61_000);
  for (const age of Object.keys(AGES) as (keyof typeof AGES)[])
    assert.equal(
      /no swearing at all/.test(audienceNote({ age, audience: '' })),
      !['young-adults', 'adults', 'older'].includes(age),
    );
});
test('a running job can be stopped, and nothing else may start meanwhile', async () => {
  control('hang-research', true);
  await call('POST', '/api/create', topic('Something slow'));
  const second = await call('POST', '/api/create', topic('Another'));
  assert.equal(second.code, 409);
  assert.equal((await call('POST', `/api/projects/${id}/undo`, {})).code, 409);
  await new Promise((r) => setTimeout(r, 400));
  const t = Date.now();
  await call('POST', '/api/stop', {});
  assert.equal((await finished()).state, 'stopped');
  assert.ok(Date.now() - t < 5000);
  control('hang-research', false);
  assert.deepEqual(await call('GET', '/api/drafts'), []);
});
test('scenes can be reworded, moved, copied and deleted, and every step undone', async () => {
  const order = async () => (await call('GET', `/api/projects/${id}`)).project.scenes.map((s: any) => s.id).join();
  const start = await order();
  await call('PUT', `/api/projects/${id}/scenes/s02/lines`, {
    lines: [{ speaker: 'narrator', text: 'Completely new words here, nothing matches.' }],
  });
  await finished();
  await call('POST', `/api/projects/${id}/scenes/s02/move`, { to: 4 });
  assert.equal(await order(), 's01,s03,s04,s05,s02,s06,s07,s08,s09');
  await call('POST', `/api/projects/${id}/scenes/s02/copy`, {});
  assert.equal(await order(), 's01,s03,s04,s05,s02,s10,s06,s07,s08,s09');
  await call('DELETE', `/api/projects/${id}/scenes/s01`);
  assert.equal(await order(), 's03,s04,s05,s02,s10,s06,s07,s08,s09');
  for (let i = 0; i < 4; i++) assert.equal((await call('POST', `/api/projects/${id}/undo`, {})).code, 200);
  assert.equal(await order(), start);
  assert.match((await call('POST', `/api/projects/${id}/undo`, {})).error!, /Nothing to undo/);
});
test('projects can be renamed, copied, deleted and brought back', async () => {
  await call('POST', `/api/projects/${id}/rename`, { title: '  A   new title ' });
  assert.equal(loadProject(id).script.title, 'A new title');
  const copy = await call('POST', `/api/projects/${id}/copy`, {});
  const { trashed } = await call('DELETE', `/api/projects/${copy.id}`);
  assert.equal((await call<any[]>('GET', '/api/projects')).length, 1);
  assert.equal((await call('POST', '/api/untrash', { name: '../../etc~1' })).code, 400);
  assert.equal((await call('POST', '/api/untrash', { name: trashed })).id, copy.id);
  assert.equal((await call<any[]>('GET', '/api/projects')).length, 2);
});
test('the last message of a burst reaches the page', async () => {
  const page = await fetch(`${base}/api/events`),
    reader = page.body!.getReader();
  let done = () => {};
  jobs.start('Burst', undefined, async (report) => {
    for (const message of ['one', 'two', 'three']) report({ stage: message, message });
    await new Promise<void>((r) => (done = r));
  });
  let seen = '';
  while (!seen.includes('three')) {
    const next = await Promise.race([reader.read(), new Promise<null>((r) => setTimeout(r, 2000, null))]);
    assert.ok(next && !next.done, 'the page never heard about the last step');
    seen += new TextDecoder().decode(next.value);
  }
  assert.ok(jobs.running);
  done();
  await finished();
  await reader.cancel();
});
test('settings are checked, and other web sites are refused', async () => {
  const bad = await call('POST', `/api/projects/${id}/settings`, { tempo: 99 });
  assert.equal(bad.code, 400);
  assert.match(bad.error!, /^tempo:/);
  assert.equal((await fetch(`${base}/api/projects`, { headers: { origin: 'https://evil.example' } })).status, 403);
  assert.equal((await fetch(`${base}/api/projects/${id}/file/..%2F..%2Fcalls.txt`)).status, 404);
  const status = await call('GET', '/api/status');
  assert.equal(status.checks.find((c: any) => c.id === 'writing').state, 'ok');
  assert.equal(status.checks.find((c: any) => c.id === 'voice').state, 'missing');
});
test('new words keep every animation cue valid', () => {
  for (const s of loadProject(id).scenes) {
    const next = withLines(s, [
      { speaker: 'narrator', text: 'Seven unrelated purple words were typed right here today.' },
    ]);
    assert.deepEqual(
      sceneProblems(next).filter((p) => /cue/.test(p)),
      [],
    );
    assert.equal(next.timeline.length, s.timeline.length);
  }
  assert.throws(() => withLines(loadProject(id).scenes[0], [{ speaker: 'narrator', text: ' ' }]), /at least one line/);
});
test('chapters appear only when YouTube would accept them', () => {
  const p = loadProject(id);
  p.script.chapters = [
    { title: 'One', scene: 's01' },
    { title: 'Two', scene: 's04' },
    { title: 'Three', scene: 's07' },
  ];
  const list = chapterList(p);
  assert.equal(list.length, 3);
  assert.match(list[0], /^0:00 One$/);
  assert.ok(youtubeDetails(p).description.includes('0:00 One'));
  p.script.chapters[1].scene = 's02';
  assert.deepEqual(chapterList(p), []);
});
test('the description says it is AI-made, hides notes to the maker and never cuts a link', () => {
  const p = loadProject(id);
  // Without claims to go by, every source is listed.
  for (const s of p.scenes) s.claims = [];
  p.research!.sources = [
    { id: 'a', title: 'Vets (AAHA; page could not be opened)', url: 'https://example.com/a' },
    ...Array.from({ length: 200 }, (_, i) => ({
      id: `s${i}`,
      title: `Site ${i}`,
      url: `https://example.com/${i}/end`,
    })),
  ] as never;
  const { description } = youtubeDetails(p);
  assert.match(description, /Animation and narration are AI-generated\./);
  assert.match(description, /^Vets \(AAHA\): https:\/\/example\.com\/a$/m);
  assert.ok(description.length <= 5000);
  assert.match(description, /\/end$/);
  for (const v of Object.values(p.voices)) v.provider = 'recording';
  assert.match(youtubeDetails(p).description, /The animation is AI-generated\./);
});
test('the AI disclosure is never said twice', () => {
  const p = loadProject(id);
  p.script.description = 'A robot guesses. The script, voices and visuals are AI-made.';
  assert.equal(youtubeDetails(p).description.match(/AI-(made|generated)/g)!.length, 1);
});
test('keys are written to .env without disturbing the rest', () => {
  assert.equal(
    updateEnvText('# hi\nSTUDIO_LLM=auto\nPORT=1\n', { STUDIO_LLM: 'offline', ELEVENLABS_API_KEY: 'k' }),
    '# hi\nSTUDIO_LLM=offline\nPORT=1\nELEVENLABS_API_KEY=k\n',
  );
  assert.throws(() => saveEnv({ ELEVENLABS_API_KEY: 'a\nPORT=1' }, path.join(dir, '.env')), /does not look like a key/);
  assert.throws(() => saveEnv({ PATH: 'x' } as never, path.join(dir, '.env')), /cannot be changed/);
});
test('the ElevenLabs voice list is read', () => {
  assert.deepEqual(readVoices({ voices: [{ voice_id: 'a', name: 'Roger', preview_url: null }] }), [
    { id: 'a', name: 'Roger', preview: undefined },
  ]);
});
