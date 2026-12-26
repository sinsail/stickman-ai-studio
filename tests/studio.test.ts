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
  STUDIO_LLM: 'claude-code',
  CLAUDE_BIN: bin,
  FAKE_CLAUDE_DIR: dir,
});
for (const k of ['ANTHROPIC_API_KEY', 'ELEVENLABS_API_KEY']) delete process.env[k];
const { createApp } = await import('../src/dashboard/app');
const { withLines } = await import('../src/video-editor/manual');
const { chapterList, youtubeDetails } = await import('../src/storytelling/youtube');
const { updateEnvText, saveEnv } = await import('../src/setup/env');
const { readVoices } = await import('../src/voiceover/elevenlabs');
const { sceneProblems } = await import('../src/scene-generator');
const { loadProject } = await import('../src/core/store');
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
