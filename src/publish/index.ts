/** Sends a video the owner has approved to the accounts the owner chose. Anything else is refused here. */
import fs from 'node:fs';
import type { Report } from '../core/progress';
import type { Project } from '../core/schema';
import { projectDir, writeJson } from '../core/store';
import { resolveVideo } from '../animation-engine/resolve';
import { isCurrent, videoFile } from '../render';
import { youtubeDetails } from '../storytelling/youtube';
import { findAccount, PLATFORMS, readAccounts, type Platform } from './accounts';
import { send, VISIBILITY, type Posted, type Visibility } from './platforms';

export interface Uploaded extends Posted {
  account: string;
  name: string;
  platform: Platform;
  at: string;
  /** Which render was sent, so the same video is not sent twice by accident. */
  render: string;
}
const log = (id: string) => projectDir(id, 'uploads.json');
export function uploads(id: string): Uploaded[] {
  try {
    return JSON.parse(fs.readFileSync(log(id), 'utf8'));
  } catch {
    return [];
  }
}
const renderKey = (p: Project) => fs.readFileSync(videoFile(p, 'final').replace('.mp4', '.key'), 'utf8');

export interface UploadOptions {
  accounts: string[];
  visibility?: Visibility;
  ai?: boolean;
  /** 1, 2 or 3: which thumbnail goes with a long video. */
  thumbnail?: number;
  /** Send it even though the same render is already on that account. */
  again?: boolean;
}
/** The short text for TikTok, Facebook and Instagram: what the video is about, that AI made it, and the hashtags. */
export function caption(p: Project) {
  const about = p.script.description.split('\n').find((l) => l.trim()) ?? p.script.title,
    ai = /\bAI\b/.test(about) ? '' : 'Made with AI animation.';
  return [about.slice(0, 1500), ai, p.script.hashtags.slice(0, 5).join(' ')].filter(Boolean).join('\n\n');
}
/** Everything that can be known to go wrong is said before the first byte is sent. */
export function checkUpload(p: Project, o: UploadOptions) {
  if (p.status !== 'approved' || !isCurrent(p, 'final'))
    throw new Error('Only a video you have approved can be uploaded. Render it, watch it, and approve it first.');
  if (!o.accounts.length) throw new Error('Choose at least one account.');
  const visibility = o.visibility ?? 'private';
  if (!VISIBILITY.includes(visibility)) throw new Error('Choose private, unlisted or public.');
  const accounts = [...new Set(o.accounts)].map(findAccount),
    done = uploads(p.id),
    render = renderKey(p),
    twice = accounts.filter((a) => done.some((u) => u.account === a.id && u.render === render));
  if (twice.length && !o.again)
    throw new Error(
      `This video is already on ${twice.map((a) => a.name).join(' and ')}. Leave it out, or choose to send it again.`,
    );
  if (visibility !== 'public' && accounts.some((a) => a.platform === 'instagram'))
    throw new Error('Instagram has no private uploads or drafts. Choose "Public", or untick Instagram.');
  const { seconds } = resolveVideo(p);
  for (const [platform, most] of [
    ['tiktok', 600],
    ['instagram', 900],
  ] as const)
    if (seconds > most && accounts.some((a) => a.platform === platform))
      throw new Error(
        `${PLATFORMS[platform].name} takes at most ${most / 60} minutes from other programs. Make a Short from this video instead.`,
      );
  return { accounts, visibility, render, seconds };
}
export async function uploadVideo(p: Project, o: UploadOptions, report: Report) {
  const { accounts, visibility, render, seconds } = checkUpload(p, o),
    y = youtubeDetails(p),
    thumbnail = projectDir(p.id, 'thumbnails', `thumbnail-${o.thumbnail ?? 1}.png`),
    said: string[] = [],
    failed: string[] = [];
  for (const a of accounts) {
    const where = `${PLATFORMS[a.platform].name} (${a.name})`;
    report({ stage: 'upload', message: `Sending to ${where}` });
    try {
      const posted = await send[a.platform](
        a,
        {
          file: videoFile(p, 'final'),
          seconds,
          vertical: p.settings.format === 'short',
          title: y.title,
          description: y.description,
          caption: caption(p),
          tags: y.tags,
          forKids: y.forKids,
          ai: o.ai ?? true,
          visibility,
          thumbnail: fs.existsSync(thumbnail) ? thumbnail : undefined,
        },
        report,
      );
      // Written after each one, so a later failure cannot make the studio forget what is already online.
      writeJson(log(p.id), [
        ...uploads(p.id),
        { ...posted, account: a.id, name: a.name, platform: a.platform, at: new Date().toISOString(), render },
      ]);
      said.push(`${where}: ${posted.state}.${posted.note ? ` ${posted.note}` : ''}`);
    } catch (e) {
      if ((e as Error).name === 'Cancelled' || (e as Error).name === 'AbortError') throw e;
      failed.push(`${where}: ${(e as Error).message}`);
      report({ stage: 'upload', message: failed.at(-1)!, level: 'warn' });
    }
  }
  if (!said.length) throw new Error(`Nothing was uploaded. ${failed.join(' ')}`);
  return `Uploaded. ${said.join(' ')}${failed.length ? ` Not uploaded: ${failed.join(' ')}` : ''}`;
}
/** Accounts that take a video by itself after approval, unless they have it. It arrives private or as a draft. */
export function autoAccounts(p: Project) {
  const has = uploads(p.id).filter((u) => u.render === renderKey(p));
  return readAccounts()
    .filter((a) => a.auto && a.platform !== 'instagram' && !has.some((u) => u.account === a.id))
    .map((a) => a.id);
}
