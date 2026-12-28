/** How each platform takes a video. Written from their own documentation, December 2026. */
import type { Language } from '../core/language';
import fs from 'node:fs';
import type { Report } from '../core/progress';
import { freshToken, type Account } from './accounts';
import { call, form, json, PlatformError, readPart, until } from './http';
import { signal, sleep } from './wait';

export const VISIBILITY = ['private', 'unlisted', 'public'] as const;
export type Visibility = (typeof VISIBILITY)[number];
export interface Post {
  file: string;
  seconds: number;
  vertical: boolean;
  title: string;
  /** The long YouTube text, and a short one for the others. */
  description: string;
  caption: string;
  tags: string[];
  language: Language;
  forKids: boolean;
  /** Ask the platform to label the video as made with AI. */
  ai: boolean;
  visibility: Visibility;
  thumbnail?: string;
}
export interface Posted {
  state: 'private' | 'unlisted' | 'public' | 'draft';
  link: string;
  note?: string;
}
type Send = (a: Account, post: Post, report: Report) => Promise<Posted>;
const MB = 1024 * 1024;
const GRAPH = 'https://graph.facebook.com/v27.0';
const progress = (report: Report, name: string, done: number, total: number) =>
  report({
    stage: 'upload',
    message: `Uploading to ${name}: ${Math.round(done / MB)} of ${Math.max(1, Math.round(total / MB))} MB`,
    percent: (done / total) * 100,
  });

/** Google keeps what has arrived, so a broken connection carries on where it stopped. */
const youtube: Send = async (a, post, report) => {
  const token = await freshToken(a),
    size = fs.statSync(post.file).size,
    auth = { authorization: `Bearer ${token}` };
  const start = await fetch(
    `https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status&notifySubscribers=${post.visibility === 'public'}`,
    {
      method: 'POST',
      headers: {
        ...auth,
        'content-type': 'application/json; charset=UTF-8',
        'x-upload-content-length': String(size),
        'x-upload-content-type': 'video/mp4',
      },
      body: JSON.stringify({
        snippet: {
          title: post.title,
          description: post.description,
          tags: post.tags,
          categoryId: '27',
          defaultLanguage: post.language,
          defaultAudioLanguage: post.language,
        },
        // Always said out loud: YouTube makes a video public when this is missing.
        status: {
          privacyStatus: post.visibility,
          selfDeclaredMadeForKids: post.forKids,
          containsSyntheticMedia: post.ai,
        },
      }),
      signal: signal(60_000),
    },
  );
  const to = start.headers.get('location');
  if (!start.ok || !to) {
    const { error } = await start.json().catch(() => ({ error: null }));
    throw new PlatformError(
      `YouTube said no: ${error?.message ?? `it answered with error ${start.status}`}`,
      start.status,
    );
  }
  let at = 0,
    failures = 0,
    video: { id: string; status?: { privacyStatus?: string } } | null = null;
  while (!video) {
    const end = Math.min(size, at + 8 * MB);
    let r: Response | null = null;
    try {
      r = failures
        ? await fetch(to, { method: 'PUT', headers: { 'content-range': `bytes */${size}` }, signal: signal(60_000) })
        : await fetch(to, {
            method: 'PUT',
            headers: { 'content-range': `bytes ${at}-${end - 1}/${size}`, 'content-type': 'video/mp4' },
            body: await readPart(post.file, at, end),
            signal: signal(10 * 60_000),
          });
    } catch {
      signal().throwIfAborted();
    }
    if (r?.status === 308) {
      at = Number(/(\d+)$/.exec(r.headers.get('range') ?? '')?.[1] ?? -1) + 1;
      failures = 0;
      progress(report, 'YouTube', at, size);
    } else if (r?.ok) video = await r.json();
    else if (r && r.status < 500 && r.status !== 429) {
      const { error } = await r.json().catch(() => ({ error: null }));
      throw new PlatformError(`YouTube stopped the upload: ${error?.message ?? `error ${r.status}`}`, r.status);
    } else {
      if (++failures > 6) throw new PlatformError('The connection to YouTube kept breaking. Try again later.');
      report({ stage: 'upload', message: 'The connection broke. Carrying on in a moment', level: 'warn' });
      await sleep(1000 * 2 ** failures);
    }
  }
  const { id } = video,
    notes: string[] = [],
    state = (video.status?.privacyStatus ?? post.visibility) as Visibility;
  if (state !== post.visibility) notes.push(`YouTube made it ${state} instead of ${post.visibility}.`);
  if (post.thumbnail && !post.vertical)
    await call(
      'YouTube',
      `https://www.googleapis.com/upload/youtube/v3/thumbnails/set?uploadType=media&videoId=${id}`,
      {
        method: 'POST',
        headers: { ...auth, 'content-type': 'image/png' },
        body: new Uint8Array(fs.readFileSync(post.thumbnail)),
      },
    ).catch((e: Error) =>
      notes.push(
        `The thumbnail was not added (${e.message}). Add it by hand; YouTube asks you to verify your phone first.`,
      ),
    );
  return { state, link: `https://studio.youtube.com/video/${id}/edit`, ...(notes.length && { note: notes.join(' ') }) };
};

/** TikTok gets a draft: it appears in the app's inbox, and the owner writes the text and posts it there. */
const tiktok: Send = async (a, post, report) => {
  const token = await freshToken(a),
    size = fs.statSync(post.file).size,
    // Parts are 5 to 64 MB, and what is left over goes with the last one.
    part = size < 20 * MB ? size : 10 * MB,
    parts = Math.floor(size / part);
  const { data } = await call(
    'TikTok',
    'https://open.tiktokapis.com/v2/post/publish/inbox/video/init/',
    json(token, {
      source_info: { source: 'FILE_UPLOAD', video_size: size, chunk_size: part, total_chunk_count: parts },
    }),
  );
  for (let i = 0; i < parts; i++) {
    const from = i * part,
      end = i === parts - 1 ? size : from + part,
      body = await readPart(post.file, from, end);
    for (let n = 1; ; n++) {
      const r = await fetch(data.upload_url, {
        method: 'PUT',
        headers: { 'content-type': 'video/mp4', 'content-range': `bytes ${from}-${end - 1}/${size}` },
        body,
        signal: signal(10 * 60_000),
      }).catch(() => null);
      signal().throwIfAborted();
      if (r?.ok) break;
      if (n === 4 || (r && r.status < 500))
        throw new PlatformError(`TikTok stopped the upload (error ${r?.status ?? 'connection'}).`);
      await sleep(2000 * n);
    }
    progress(report, 'TikTok', end, size);
  }
  report({ stage: 'upload', message: 'TikTok is getting the draft ready' });
  const state = await until(async () => {
    const { data: s } = await call(
      'TikTok',
      'https://open.tiktokapis.com/v2/post/publish/status/fetch/',
      json(token, { publish_id: data.publish_id }),
    );
    if (s.status === 'FAILED') throw new PlatformError(`TikTok could not use the video (${s.fail_reason}).`);
    return ['SEND_TO_USER_INBOX', 'PUBLISH_COMPLETE'].includes(s.status) ? 'ready' : null;
  }, 10);
  return {
    state: 'draft',
    link: 'https://www.tiktok.com/',
    note: `${state ? 'Open' : 'TikTok is still working on it. In a while, open'} the TikTok app, go to Inbox, and finish the post there. Paste the text from the Publish tab.`,
  };
};

const metaUpload = async (platform: string, to: string, token: string, file: string) => {
  const size = fs.statSync(file).size;
  await call(platform, to, {
    method: 'POST',
    headers: { authorization: `OAuth ${token}`, offset: '0', file_size: String(size) },
    body: await fs.openAsBlob(file),
    signal: signal(30 * 60_000),
  });
};
const facebook: Send = async (a, post, report) => {
  const live = post.visibility === 'public',
    size = fs.statSync(post.file).size,
    link = `https://www.facebook.com/${a.ref}`,
    drafts = 'It waits as a draft in Meta Business Suite, under Content.';
  progress(report, 'Facebook', 0, size);
  // Reels are upright and at most 90 seconds. Anything else is an ordinary Page video.
  if (post.vertical && post.seconds <= 90) {
    const { video_id, upload_url } = await call(
      'Facebook',
      `${GRAPH}/${a.ref}/video_reels`,
      json(a.token, { upload_phase: 'start' }),
    );
    await metaUpload('Facebook', upload_url, a.token, post.file);
    await call(
      'Facebook',
      `${GRAPH}/${a.ref}/video_reels`,
      json(a.token, {
        upload_phase: 'finish',
        video_id,
        video_state: live ? 'PUBLISHED' : 'DRAFT',
        title: post.title,
        description: post.caption,
      }),
    );
    return live
      ? { state: 'public', link: `https://www.facebook.com/reel/${video_id}` }
      : { state: 'draft', link, note: drafts };
  }
  const app = process.env.META_APP_ID;
  const { id } = await call(
    'Facebook',
    `${GRAPH}/${app}/uploads?${new URLSearchParams({ file_name: 'video.mp4', file_length: String(size), file_type: 'video/mp4' })}`,
    { method: 'POST', headers: { authorization: `Bearer ${a.person}` } },
  ).catch((e: PlatformError) => {
    throw e.status === 400 || e.status === 401
      ? new Error(`${e.message} If your sign-in is older than 60 days, connect Facebook again in Setup.`)
      : e;
  });
  const sent = await call('Facebook', `${GRAPH}/${id}`, {
    method: 'POST',
    headers: { authorization: `OAuth ${a.person}`, file_offset: '0' },
    body: await fs.openAsBlob(post.file),
    signal: signal(30 * 60_000),
  });
  const v = await call('Facebook', `https://graph-video.facebook.com/v27.0/${a.ref}/videos`, {
    ...form({
      title: post.title,
      description: post.caption,
      fbuploader_video_file_chunk: sent.h,
      ...(!live && { published: 'false', unpublished_content_type: 'DRAFT' }),
    }),
    headers: { authorization: `Bearer ${a.token}`, 'content-type': 'application/x-www-form-urlencoded' },
  });
  return live ? { state: 'public', link: `https://www.facebook.com/${v.id}` } : { state: 'draft', link, note: drafts };
};

/** Instagram has no drafts for other programs: what is sent is public straight away. */
const instagram: Send = async (a, post, report) => {
  if (post.visibility !== 'public')
    throw new Error('Instagram has no private uploads or drafts. Choose "public", or leave Instagram out.');
  const size = fs.statSync(post.file).size;
  progress(report, 'Instagram', 0, size);
  const { id, uri } = await call(
    'Instagram',
    `${GRAPH}/${a.ref}/media`,
    json(a.token, { media_type: 'REELS', upload_type: 'resumable', caption: post.caption, is_ai_generated: post.ai }),
  );
  await metaUpload('Instagram', uri, a.token, post.file);
  report({ stage: 'upload', message: 'Instagram is preparing the video' });
  const auth = { headers: { authorization: `Bearer ${a.token}` } };
  const ready = await until(async () => {
    const s = await call('Instagram', `${GRAPH}/${id}?fields=status_code,status`, auth);
    if (s.status_code === 'ERROR' || s.status_code === 'EXPIRED')
      throw new PlatformError(`Instagram could not use the video (${s.status ?? s.status_code}).`);
    return s.status_code === 'FINISHED' || null;
  }, 10);
  if (!ready) throw new Error('Instagram needed more than 10 minutes, so nothing was posted. Try again later.');
  const posted = await call('Instagram', `${GRAPH}/${a.ref}/media_publish`, json(a.token, { creation_id: id })).catch(
    (e: PlatformError) => {
      throw e.status
        ? e
        : new Error('The connection broke while Instagram was posting. Look at your profile before you try again.');
    },
  );
  const { permalink } = await call('Instagram', `${GRAPH}/${posted.id}?fields=permalink`, auth).catch(() => ({
    permalink: '',
  }));
  return { state: 'public', link: permalink || 'https://www.instagram.com/' };
};
export const send = { youtube, tiktok, facebook, instagram } satisfies Record<Account['platform'], Send>;
