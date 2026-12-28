/** Sends videos to the owner's accounts: approved ones, or by a rule the owner set. Anything else is refused here. */
import fs from 'node:fs';
import type { Report } from '../core/progress';
import type { Project } from '../core/schema';
import { projectDir, writeJson } from '../core/store';
import { checkCancelled } from '../core/job';
import { resolveVideo } from '../animation-engine/resolve';
import { isCurrent, videoFile } from '../render';
import { scriptNotes } from '../storytelling/review';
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
export function checkUpload(p: Project, o: UploadOptions, unseen = false) {
  if (!isCurrent(p, 'final') || (p.status !== 'approved' && !unseen))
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
/** `unseen` is only for accounts the owner has set to receive videos without approval. */
export async function uploadVideo(p: Project, o: UploadOptions, report: Report, unseen = false) {
  const { accounts, visibility, render, seconds } = checkUpload(p, o, unseen),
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
          language: p.input.language,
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
/** Reasons why nobody should see this video before the owner has looked at it. */
function doubts(p: Project, qc: { ok: boolean }) {
  const notes = scriptNotes(p);
  return [
    !qc.ok && 'some checks failed',
    !notes && 'its facts were not compared with the sources',
    notes?.facts.some((f) => f.state === 'problem') && 'the fact check found something wrong',
    notes?.changed.length && 'scenes changed after the fact check',
  ].filter((x) => typeof x === 'string');
}
/** Accounts the owner has set to receive videos at this point. One that already has this video is left alone. */
export function waitingAccounts(p: Project, stage: 'approved' | 'rendered') {
  const has = new Set(uploads(p.id).map((u) => u.account));
  return readAccounts().filter((a) => a.rule.startsWith(`${stage}-`) && !has.has(a.id));
}
/** Uploads by itself, the way the owner set it for each account. A problem here never undoes the finished video. */
export async function uploadByRule(
  p: Project,
  stage: 'approved' | 'rendered',
  report: Report,
  qc: { ok: boolean } = { ok: true },
): Promise<string> {
  const accounts = waitingAccounts(p, stage);
  if (!accounts.length) return '';
  const why = stage === 'rendered' ? doubts(p, qc) : [];
  if (why.length) return `Not uploaded by itself, because ${why.join(' and ')}. Look at it under Checks first.`;
  const said: string[] = [];
  for (const visibility of ['private', 'public'] as const) {
    const ids = accounts.filter((a) => a.rule.endsWith(visibility)).map((a) => a.id);
    if (!ids.length) continue;
    try {
      said.push(await uploadVideo(p, { accounts: ids, visibility }, report, stage === 'rendered'));
    } catch (e) {
      checkCancelled();
      said.push((e as Error).message);
    }
  }
  return said.join(' ');
}
