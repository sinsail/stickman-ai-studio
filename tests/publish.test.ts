/** Uploading, against a stand-in for the four platforms that listens on this computer. Nothing reaches the internet. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio publish '));
Object.assign(process.env, {
  STUDIO_PROJECTS_DIR: path.join(dir, 'projects'),
  STUDIO_RENDERS_DIR: path.join(dir, 'renders'),
  STUDIO_MODELS_DIR: path.join(dir, 'models'),
  STUDIO_STYLE_DIR: path.join(dir, 'my-style'),
  STUDIO_LLM: 'offline',
  YOUTUBE_CLIENT_ID: 'yt-id',
  YOUTUBE_CLIENT_SECRET: 'yt-secret',
  TIKTOK_CLIENT_KEY: 'tt-key',
  TIKTOK_CLIENT_SECRET: 'tt-secret',
  META_APP_ID: 'meta-id',
  META_APP_SECRET: 'meta-secret',
});
interface Seen {
  method: string;
  host: string;
  path: string;
  q: URLSearchParams;
  headers: http.IncomingHttpHeaders;
  body: Buffer;
}
const seen: Seen[] = [];
/** Each test may change how a platform answers. */
let answer: (r: Seen) => [number, unknown, Record<string, string>?] | 'hang up' = () => [404, {}];
const platform = http.createServer((q, r) => {
  const parts: Buffer[] = [];
  q.on('data', (d) => parts.push(d));
  q.on('end', () => {
    const [, host, ...rest] = q.url!.split('/'),
      u = new URL(`http://x/${rest.join('/')}`),
      s = {
        method: q.method!,
        host,
        path: u.pathname,
        q: u.searchParams,
        headers: q.headers,
        body: Buffer.concat(parts),
      };
    seen.push(s);
    const a = answer(s);
    if (a === 'hang up') return void q.socket.destroy();
    r.writeHead(a[0], { 'content-type': 'application/json', ...a[2] });
    r.end(a[1] === null ? '' : JSON.stringify(a[1]));
  });
});
const realFetch = globalThis.fetch;
globalThis.fetch = (input, init) => {
  const u = new URL(String(input));
  if (u.hostname === 'localhost') return realFetch(u, init);
  return realFetch(
    `http://localhost:${(platform.address() as AddressInfo).port}/${u.host}${u.pathname}${u.search}`,
    init,
  );
};
const { createApp } = await import('../src/dashboard/app'),
  { sampleProject } = await import('../src/studio'),
  { saveProject, loadProject } = await import('../src/core/store'),
  { contentKey, videoFile } = await import('../src/render'),
  { signInUrl, readAccounts } = await import('../src/publish/accounts'),
  { uploads, uploadByRule } = await import('../src/publish'),
  { wordsHash } = await import('../src/storytelling/review');
const { app, jobs } = createApp();
let server: http.Server, base: string, id: string;
const video = Buffer.alloc(21 * 1024 * 1024, 'stickman ');

const call = async (method: string, url: string, body?: unknown): Promise<any> => {
  const r = await realFetch(base + url, {
    method,
    redirect: 'manual',
    ...(body !== undefined && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  });
  return r.status === 302 ? { to: r.headers.get('location') } : r.json();
};
const finished = async () => {
  while (jobs.running) await new Promise((r) => setTimeout(r, 20));
  return jobs.current!;
};
const approve = () => {
  const p = loadProject(id);
  fs.writeFileSync(videoFile(p, 'final'), video);
  fs.writeFileSync(videoFile(p, 'final').replace('.mp4', '.key'), contentKey(p));
  return call('POST', `/api/projects/${id}/approve`, {});
};
const upload = async (body: object) => {
  const r = await call('POST', `/api/projects/${id}/upload`, body);
  if (r.error) return r.error as string;
  const j = await finished();
  return `${j.state}: ${j.message}`;
};
before(async () => {
  await new Promise<void>((r) => platform.listen(0, () => r()));
  await new Promise<void>((r) => (server = app.listen(0, '127.0.0.1', () => r())));
  base = `http://localhost:${(server.address() as AddressInfo).port}`;
  const p = await sampleProject();
  p.settings.format = 'short';
  p.status = 'draft';
  saveProject(p);
  id = p.id;
});
after(() => {
  server.close();
  platform.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

const google = (r: Seen): [number, unknown] | null =>
  r.path === '/token'
    ? [
        200,
        {
          access_token: 'yt-token',
          expires_in: 3600,
          ...(String(r.body).includes('authorization_code') && { refresh_token: 'yt-lasting' }),
        },
      ]
    : r.path === '/youtube/v3/channels'
      ? [200, { items: [{ id: 'UC1', snippet: { title: 'Why Is My Brain' } }] }]
      : null;
const signIn = async (login: 'youtube' | 'tiktok' | 'meta') => {
  const u = new URL(signInUrl(login));
  assert.deepEqual(await call('GET', `/api/accounts/${login}/done?state=${u.searchParams.get('state')}&code=once`), {
    to: '/#setup',
  });
  return { url: u, news: await call('GET', '/api/accounts/news') };
};

test('a sign-in that was not started here is refused, and one that was works once', async () => {
  answer = (r) => google(r) ?? [500, {}];
  await call('GET', '/api/accounts/youtube/done?state=made-up&code=stolen');
  assert.match((await call('GET', '/api/accounts/news')).text, /not started here/);
  assert.equal(seen.length, 0);
  const { url, news } = await signIn('youtube');
  assert.deepEqual(news, { ok: true, text: 'Connected: Why Is My Brain.' });
  assert.equal(await call('GET', '/api/accounts/news'), null);
  await call('GET', `/api/accounts/youtube/done?state=${url.searchParams.get('state')}&code=again`);
  assert.equal((await call('GET', '/api/accounts/news')).ok, false);
  assert.equal(readAccounts().length, 1);
});
test('sign-ins never reach the page, and the file is private', async () => {
  const s = await call('GET', '/api/status');
  assert.deepEqual(s.accounts, [{ id: 'youtube:UC1', platform: 'youtube', name: 'Why Is My Brain', rule: 'ask' }]);
  assert.doesNotMatch(JSON.stringify(s), /yt-token|yt-lasting|yt-secret|meta-secret/);
  if (process.platform !== 'win32')
    assert.equal(fs.statSync(path.join(dir, 'my-style', 'accounts.json')).mode & 0o777, 0o600);
});
test('an account connected with the first version keeps working and keeps its choice', async () => {
  const file = path.join(dir, 'my-style', 'accounts.json'),
    now = fs.readFileSync(file, 'utf8'),
    [{ rule: _, ...old }] = JSON.parse(now);
  for (const [auto, rule] of [
    [true, 'approved-private'],
    [false, 'ask'],
  ] as const) {
    fs.writeFileSync(file, JSON.stringify([{ ...old, auto }]));
    assert.equal((await call('GET', '/api/status')).accounts[0].rule, rule);
  }
  fs.writeFileSync(file, now);
});
test('nothing is uploaded before the owner approves', async () => {
  seen.length = 0;
  assert.match(await upload({ accounts: ['youtube:UC1'], visibility: 'public' }), /Only a video you have approved/);
  assert.equal(seen.length, 0);
  await approve();
  assert.equal(seen.length, 0, 'approving alone sends nothing');
});
test('YouTube gets a private video, whole, even when the connection breaks', async () => {
  const got: Buffer[] = [];
  let size = 0,
    broken = false;
  answer = (r) => {
    const g = google(r);
    if (g) return g;
    if (r.method === 'POST' && r.path === '/upload/youtube/v3/videos')
      return [200, null, { location: 'https://up.test/session' }];
    if (r.host !== 'up.test') return [500, {}];
    const range = r.headers['content-range']!;
    if (!range.startsWith('bytes */')) {
      if (size && !broken) {
        broken = true;
        return 'hang up';
      }
      assert.equal(Number(/bytes (\d+)-/.exec(range)![1]), size);
      got.push(r.body);
      size += r.body.length;
    }
    return size === video.length
      ? [200, { id: 'vid1', status: { privacyStatus: 'private' } }]
      : [308, null, { range: `bytes=0-${size - 1}` }];
  };
  seen.length = 0;
  assert.match(await upload({ accounts: ['youtube:UC1'] }), /^done: Uploaded\. YouTube \(Why Is My Brain\): private\./);
  assert.ok(broken);
  assert.ok(Buffer.concat(got).equals(video));
  const { snippet, status } = JSON.parse(String(seen.find((r) => r.path === '/upload/youtube/v3/videos')!.body));
  assert.deepEqual(status, { privacyStatus: 'private', selfDeclaredMadeForKids: false, containsSyntheticMedia: true });
  assert.ok(snippet.title && snippet.description.includes('AI'));
  assert.equal(
    (await call('GET', `/api/projects/${id}`)).uploads[0].link,
    'https://studio.youtube.com/video/vid1/edit',
  );
});
test('the same video is not sent twice unless the owner asks for it', async () => {
  seen.length = 0;
  assert.match(await upload({ accounts: ['youtube:UC1'] }), /already on Why Is My Brain/);
  assert.equal(seen.length, 0);
});
test('a sign-in that ended says so, without any key in the message', async () => {
  const all = readAccounts();
  all[0].expires = 0;
  fs.writeFileSync(path.join(dir, 'my-style', 'accounts.json'), JSON.stringify(all));
  answer = () => [400, { error: 'invalid_grant', error_description: 'refresh_token=yt-lasting was revoked' }];
  const said = await upload({ accounts: ['youtube:UC1'], again: true });
  assert.match(said, /failed: Nothing was uploaded.*Connect YouTube again/);
  assert.doesNotMatch(said, /yt-lasting/);
});
test('TikTok gets a draft in parts, and its new lasting permission is kept', async () => {
  let asked = 0;
  answer = (r) => {
    if (r.path === '/v2/oauth/token/')
      return [
        200,
        {
          access_token: 'tt',
          refresh_token: `tt-${++asked}`,
          expires_in: 86400,
          open_id: 'me',
          scope: 'user.info.basic,video.upload',
        },
      ];
    if (r.path === '/v2/user/info/')
      return [200, { data: { user: { display_name: 'brainy' } }, error: { code: 'ok' } }];
    if (r.path.endsWith('/inbox/video/init/'))
      return [200, { data: { publish_id: 'p1', upload_url: 'https://up.test/tt' }, error: { code: 'ok' } }];
    if (r.path.endsWith('/status/fetch/'))
      return [200, { data: { status: 'SEND_TO_USER_INBOX' }, error: { code: 'ok' } }];
    return [201, null];
  };
  const { url } = await signIn('tiktok');
  assert.match(url.searchParams.get('code_challenge')!, /^[0-9a-f]{64}$/);
  const all = readAccounts();
  all[1].expires = 0;
  fs.writeFileSync(path.join(dir, 'my-style', 'accounts.json'), JSON.stringify(all));
  seen.length = 0;
  assert.match(
    await upload({ accounts: ['tiktok:me'], visibility: 'public' }),
    /^done: .*brainy\): draft\. Open the TikTok app/,
  );
  assert.equal(readAccounts()[1].refresh, 'tt-2');
  const { source_info: info } = JSON.parse(String(seen.find((r) => r.path.endsWith('/init/'))!.body));
  assert.deepEqual(info, {
    source: 'FILE_UPLOAD',
    video_size: video.length,
    chunk_size: 10 * 1024 * 1024,
    total_chunk_count: 2,
  });
  assert.ok(Buffer.concat(seen.filter((r) => r.host === 'up.test').map((r) => r.body)).equals(video));
});
const meta = (r: Seen): [number, unknown] => {
  if (r.path.endsWith('/oauth/access_token')) return [200, { access_token: r.q.get('grant_type') ? 'long' : 'short' }];
  if (r.path.endsWith('/me/accounts'))
    return [
      200,
      {
        data: [
          {
            id: '10',
            name: 'Brain Page',
            access_token: 'page',
            instagram_business_account: { id: '20', username: 'brain' },
          },
        ],
      },
    ];
  if (r.path.endsWith('/video_reels'))
    return [
      200,
      String(r.body).includes('start')
        ? { video_id: '7', upload_url: 'https://rupload.facebook.com/video-upload/7' }
        : { success: true },
    ];
  if (r.path.endsWith('/uploads')) return [200, { id: 'upload:9' }];
  if (r.path.endsWith('/upload:9')) return [200, { h: 'handle' }];
  if (r.path.endsWith('/10/videos')) return [200, { id: '8' }];
  if (r.path.endsWith('/20/media')) return [200, { id: '30', uri: 'https://rupload.facebook.com/ig-api-upload/30' }];
  if (r.path.endsWith('/media_publish')) return [200, { id: '40' }];
  if (r.path.endsWith('/30')) return [200, { status_code: 'FINISHED' }];
  if (r.path.endsWith('/40')) return [200, { permalink: 'https://www.instagram.com/reel/x/' }];
  return [200, { success: true }];
};
test('Facebook gets a draft by default, and Instagram only a video that may be public', async () => {
  answer = meta;
  assert.equal((await signIn('meta')).news.text, 'Connected: Brain Page, @brain.');
  seen.length = 0;
  assert.match(await upload({ accounts: ['facebook:10', 'instagram:20'] }), /Instagram has no private uploads/);
  assert.equal(seen.length, 0);
  assert.match(await upload({ accounts: ['facebook:10'] }), /Brain Page\): draft/);
  const sent = seen.map((r) => String(r.body.subarray(0, 400))).join('\n');
  // The sample is upright and may be longer than a Reel, so either road can be taken. Both must say "draft".
  assert.match(sent, /DRAFT/);
  assert.doesNotMatch(sent, /PUBLISHED/);
  seen.length = 0;
  assert.match(await upload({ accounts: ['instagram:20'], visibility: 'public' }), /@brain\): public/);
  assert.equal(JSON.parse(String(seen[0].body)).is_ai_generated, true);
  assert.ok(seen.find((r) => r.host === 'rupload.facebook.com')!.body.equals(video));
});
test('one account that fails does not hide what is already online', async () => {
  answer = (r) =>
    r.path.endsWith('/20/media') ? [400, { error: { message: 'Bad token access_token=page' } }] : meta(r);
  const said = await upload({ accounts: ['facebook:10', 'instagram:20'], visibility: 'public', again: true });
  assert.match(said, /^done: .*Brain Page\): public.*Not uploaded: Instagram \(@brain\): .*Bad token access_token=…/);
  assert.equal(uploads(id).filter((u) => u.platform === 'instagram').length, 1);
});
test('uploading by itself after approval sends a draft when the owner chose that', async () => {
  assert.match((await call('PUT', '/api/accounts/instagram:20', { rule: 'approved-private' })).error, /no private/);
  assert.match((await call('PUT', '/api/accounts/tiktok:me', { rule: 'rendered-public' })).error, /only takes drafts/);
  assert.match((await call('PUT', '/api/accounts/facebook:10', { rule: 'anything' })).error, /Choose when/);
  await call('PUT', '/api/accounts/facebook:10', { rule: 'approved-private' });
  const log = path.join(dir, 'projects', id, 'uploads.json');
  fs.rmSync(log);
  const p = loadProject(id);
  p.script.title = 'A new title';
  // A wide video takes Facebook's other road, for ordinary Page videos.
  p.settings.format = 'long';
  p.status = 'draft';
  saveProject(p);
  answer = meta;
  seen.length = 0;
  assert.ok((await approve()).file);
  assert.match((await finished()).message!, /Brain Page\): draft/);
  assert.ok(seen.length > 0);
  assert.equal(uploads(id).at(-1)!.state, 'draft');
  assert.match(
    String(seen.find((r) => r.path.endsWith('/10/videos'))!.body),
    /published=false&unpublished_content_type=DRAFT/,
  );
});
test('an account can get videos without approval, but never one with something wrong, and only once', async () => {
  await call('PUT', '/api/accounts/facebook:10', { rule: 'rendered-public' });
  const p = loadProject(id),
    log = path.join(dir, 'projects', id, 'uploads.json'),
    go = (ok = true) => uploadByRule(p, 'rendered', () => {}, { ok });
  p.status = 'rendered';
  answer = meta;
  seen.length = 0;
  assert.equal(await go(), '', 'it is already there from the test before');
  fs.rmSync(log);
  assert.match(await go(false), /Not uploaded by itself, because some checks failed/);
  p.review = undefined;
  assert.match(await go(), /not compared with the sources/);
  const review = (state: 'confirmed' | 'problem'): any => ({
    at: '2026-12-28',
    facts: [{ scene: p.scenes[0].id, says: 'x', state, note: '', quote: '', url: '' }],
    scenes: p.scenes.map((s) => ({ scene: s.id, pull: 4, why: '', lost: '', words: wordsHash(s) })),
    takeaway: '',
    answered: true,
    fixed: [],
  });
  p.review = review('problem');
  assert.match(await go(), /found something wrong/);
  assert.equal(seen.length, 0);
  p.review = review('confirmed');
  assert.match(await go(), /Brain Page\): public/);
  assert.equal(await go(), '');
  // The page itself cannot skip approval: only the owner's setting for the account can.
  saveProject(p);
  assert.match(
    await upload({ accounts: ['facebook:10'], unseen: true, again: true }),
    /Only a video you have approved/,
  );
});
test('disconnecting forgets the sign-in', async () => {
  await approve();
  await call('DELETE', '/api/accounts/youtube:UC1');
  assert.deepEqual(
    readAccounts().map((a) => a.platform),
    ['tiktok', 'facebook', 'instagram'],
  );
  assert.match(await upload({ accounts: ['youtube:UC1'], again: true }), /not connected any more/);
});
