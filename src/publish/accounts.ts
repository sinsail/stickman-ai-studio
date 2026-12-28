/**
 * The channels and pages the owner has connected. App keys live in .env. The sign-in of each account is saved in
 * my-style/accounts.json, which only this computer's user can read and which is never committed.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../core/config';
import { moveFile } from '../core/platform';
import type { EnvName } from '../setup/env';
import { call, form, PlatformError } from './http';

export const PLATFORMS = {
  youtube: { name: 'YouTube', keys: ['YOUTUBE_CLIENT_ID', 'YOUTUBE_CLIENT_SECRET'] },
  tiktok: { name: 'TikTok', keys: ['TIKTOK_CLIENT_KEY', 'TIKTOK_CLIENT_SECRET'] },
  facebook: { name: 'Facebook', keys: ['META_APP_ID', 'META_APP_SECRET'] },
  instagram: { name: 'Instagram', keys: ['META_APP_ID', 'META_APP_SECRET'] },
} as const satisfies Record<string, { name: string; keys: [EnvName, EnvName] }>;
export type Platform = keyof typeof PLATFORMS;
/** Facebook and Instagram share one sign-in. */
export type Login = 'youtube' | 'tiktok' | 'meta';

/**
 * When a video goes to this account, and who sees it. "ask" waits for a click, "approved" for the owner's approval,
 * and "rendered" for nobody: the owner chose that for this account.
 */
export const RULES = ['ask', 'approved-private', 'approved-public', 'rendered-private', 'rendered-public'] as const;
export type Rule = (typeof RULES)[number];
export interface Account {
  id: string;
  platform: Platform;
  name: string;
  rule: Rule;
  /** The platform's own number for the channel, page or profile. */
  ref: string;
  token: string;
  refresh?: string;
  /** Facebook takes long videos only with the person's own sign-in. */
  person?: string;
  expires?: number;
}
export type PublicAccount = Pick<Account, 'id' | 'platform' | 'name' | 'rule'>;

const GRAPH = 'https://graph.facebook.com/v27.0';
const file = () => path.join(config.style, 'accounts.json');
export function readAccounts(): Account[] {
  try {
    const all: (Account & { auto?: boolean })[] = JSON.parse(fs.readFileSync(file(), 'utf8'));
    // Accounts connected with the first version had a tick, "upload after I approve", instead of a rule.
    return all.map(({ auto, ...a }) => ({ ...a, rule: a.rule ?? (auto ? 'approved-private' : 'ask') }));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw new Error('my-style/accounts.json cannot be read. Delete that file and connect your accounts again.');
  }
}
function write(all: Account[]) {
  fs.mkdirSync(config.style, { recursive: true });
  fs.writeFileSync(`${file()}.tmp`, JSON.stringify(all, null, 1), { mode: 0o600 });
  moveFile(`${file()}.tmp`, file());
}
export const publicAccounts = (): PublicAccount[] =>
  readAccounts().map(({ id, platform, name, rule }) => ({ id, platform, name, rule }));
export const findAccount = (id: string) => {
  const a = readAccounts().find((x) => x.id === id);
  if (!a) throw new Error('That account is not connected any more. Connect it again in Setup.');
  return a;
};
const change = (id: string, values: Partial<Account>) =>
  write(readAccounts().map((a) => (a.id === id ? { ...a, ...values } : a)));
export function setRule(id: string, rule: Rule) {
  if (!RULES.includes(rule)) throw new Error('Choose when videos go to this account.');
  const { platform } = findAccount(id);
  if (platform === 'instagram' && rule.endsWith('private'))
    throw new Error('Instagram has no private uploads or drafts.');
  if (platform === 'tiktok' && rule.endsWith('public')) throw new Error('TikTok only takes drafts from the studio.');
  change(id, { rule });
}
/** Forget the sign-in here, and tell the platform to end it where it has a way to. */
export async function disconnect(id: string) {
  const a = findAccount(id);
  write(readAccounts().filter((x) => x.id !== id));
  if (a.platform === 'youtube')
    await call('YouTube', 'https://oauth2.googleapis.com/revoke', form({ token: a.refresh ?? a.token })).catch(
      () => {},
    );
}
/** Connecting an account again keeps its choice and replaces its sign-in. */
function add(found: Omit<Account, 'rule'>[]) {
  const all = readAccounts();
  for (const f of found) {
    const old = all.find((a) => a.id === f.id);
    if (old) Object.assign(old, f);
    else all.push({ ...f, rule: 'ask' });
  }
  write(all);
  return found.map((f) => f.name);
}

const LOGINS: Record<Login, { platform: Platform; name: string }> = {
  youtube: { platform: 'youtube', name: 'Google' },
  tiktok: { platform: 'tiktok', name: 'TikTok' },
  meta: { platform: 'facebook', name: 'Facebook' },
};
export const isLogin = (x: string): x is Login => Object.hasOwn(LOGINS, x);
function keys(login: Login): [string, string] {
  const { name, keys: names } = PLATFORMS[LOGINS[login].platform],
    [id, secret] = names.map((k) => process.env[k] ?? '');
  if (!id || !secret) throw new Error(`Save your ${name} app keys in Setup first.`);
  return [id, secret];
}
export const hasKeys = (login: Login) => PLATFORMS[LOGINS[login].platform].keys.every((k) => Boolean(process.env[k]));
export const redirectUri = (login: Login) => `http://localhost:${config.port}/api/accounts/${login}/done`;

const waiting = new Map<string, { login: Login; verifier: string; until: number }>();
/** The platform's own sign-in page. The studio never sees a password. */
export function signInUrl(login: Login): string {
  const [id] = keys(login),
    state = crypto.randomBytes(24).toString('base64url'),
    verifier = crypto.randomBytes(48).toString('base64url'),
    digest = (how: 'hex' | 'base64url') => crypto.createHash('sha256').update(verifier).digest(how);
  for (const [k, w] of waiting) if (w.until < Date.now()) waiting.delete(k);
  waiting.set(state, { login, verifier, until: Date.now() + 15 * 60_000 });
  const common = { redirect_uri: redirectUri(login), response_type: 'code', state };
  const to = (base: string, q: Record<string, string>) => `${base}?${new URLSearchParams({ ...common, ...q })}`;
  if (login === 'youtube')
    return to('https://accounts.google.com/o/oauth2/v2/auth', {
      client_id: id,
      scope: 'https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly',
      access_type: 'offline',
      prompt: 'consent select_account',
      code_challenge: digest('base64url'),
      code_challenge_method: 'S256',
    });
  if (login === 'tiktok')
    return to('https://www.tiktok.com/v2/auth/authorize/', {
      client_key: id,
      scope: 'user.info.basic,video.upload',
      // TikTok wants this one written in hex.
      code_challenge: digest('hex'),
      code_challenge_method: 'S256',
    });
  const business = process.env.META_LOGIN_CONFIG_ID;
  return to('https://www.facebook.com/v27.0/dialog/oauth', {
    client_id: id,
    ...(business
      ? { config_id: business }
      : {
          scope:
            'pages_show_list,pages_read_engagement,pages_manage_posts,instagram_basic,instagram_content_publish,business_management',
        }),
  });
}
/** The platform sends the owner back with a code that works once. */
export async function finishSignIn(login: Login, q: { state?: string; code?: string; error?: string }) {
  const w = waiting.get(q.state ?? '');
  waiting.delete(q.state ?? '');
  if (!w || w.login !== login || w.until < Date.now())
    throw new Error('This sign-in is too old or was not started here. Press Connect again.');
  if (q.error || !q.code) throw new Error('Nothing was connected, because the sign-in was not completed.');
  const [id, secret] = keys(login),
    back = {
      code: q.code,
      redirect_uri: redirectUri(login),
      grant_type: 'authorization_code',
      code_verifier: w.verifier,
    };
  if (login === 'youtube') {
    const t = await call(
      'Google',
      'https://oauth2.googleapis.com/token',
      form({ ...back, client_id: id, client_secret: secret }),
    );
    const { items } = await call('YouTube', 'https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true', {
      headers: { authorization: `Bearer ${t.access_token}` },
    });
    const c = items?.[0];
    if (!c) throw new Error('That Google account has no YouTube channel. Make one first, or choose another account.');
    if (!t.refresh_token)
      throw new Error('Google gave no lasting permission. Press Connect again and accept everything.');
    return add([{ ...fresh(t), id: `youtube:${c.id}`, platform: 'youtube', name: c.snippet.title, ref: c.id }]);
  }
  if (login === 'tiktok') {
    const t = await call(
      'TikTok',
      'https://open.tiktokapis.com/v2/oauth/token/',
      form({ ...back, client_key: id, client_secret: secret }),
    );
    if (!String(t.scope).includes('video.upload'))
      throw new Error('TikTok did not give permission to upload. Press Connect again and leave that switch on.');
    const { data } = await call('TikTok', 'https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name', {
      headers: { authorization: `Bearer ${t.access_token}` },
    });
    return add([
      {
        ...fresh(t),
        id: `tiktok:${t.open_id}`,
        platform: 'tiktok',
        name: data?.user?.display_name || 'TikTok',
        ref: t.open_id,
      },
    ]);
  }
  const token = (values: Record<string, string>) =>
    call(
      'Facebook',
      `${GRAPH}/oauth/access_token?${new URLSearchParams({ client_id: id, client_secret: secret, ...values })}`,
    );
  const short = await token({ redirect_uri: back.redirect_uri, code: q.code }),
    long = await token({ grant_type: 'fb_exchange_token', fb_exchange_token: short.access_token }),
    pages = await call(
      'Facebook',
      `${GRAPH}/me/accounts?fields=id,name,access_token,instagram_business_account{id,username}&limit=100`,
      { headers: { authorization: `Bearer ${long.access_token}` } },
    );
  const found: Omit<Account, 'rule'>[] = [];
  for (const g of pages.data ?? []) {
    if (!g.access_token) continue;
    // Tokens of pages made this way do not run out. The person's own does, after about 60 days.
    found.push({
      id: `facebook:${g.id}`,
      platform: 'facebook',
      name: g.name,
      ref: g.id,
      token: g.access_token,
      person: long.access_token,
    });
    const ig = g.instagram_business_account;
    if (ig)
      found.push({
        id: `instagram:${ig.id}`,
        platform: 'instagram',
        name: `@${ig.username}`,
        ref: ig.id,
        token: g.access_token,
      });
  }
  if (!found.length)
    throw new Error('No Facebook Page was found. Videos can only go to a Page you manage, not to a personal profile.');
  return add(found);
}
const fresh = (t: { access_token: string; refresh_token?: string; expires_in?: number }) => ({
  token: t.access_token,
  ...(t.refresh_token && { refresh: t.refresh_token }),
  expires: Date.now() + ((t.expires_in ?? 3600) - 120) * 1000,
});
/** A sign-in that works now. YouTube's lasts an hour and TikTok's a day, so they are renewed when needed. */
export async function freshToken(a: Account): Promise<string> {
  if (a.platform === 'facebook' || a.platform === 'instagram' || (a.expires ?? 0) > Date.now()) return a.token;
  const tiktok = a.platform === 'tiktok',
    [id, secret] = keys(tiktok ? 'tiktok' : 'youtube');
  try {
    const t = await call(
      PLATFORMS[a.platform].name,
      tiktok ? 'https://open.tiktokapis.com/v2/oauth/token/' : 'https://oauth2.googleapis.com/token',
      form({
        [tiktok ? 'client_key' : 'client_id']: id,
        client_secret: secret,
        grant_type: 'refresh_token',
        refresh_token: a.refresh ?? '',
      }),
    );
    // TikTok replaces the lasting permission every time, and the old one stops working.
    change(a.id, fresh(t));
    return t.access_token;
  } catch (e) {
    if (e instanceof PlatformError && e.status >= 400 && e.status < 500)
      throw new Error(`The sign-in for ${a.name} has ended. Connect ${PLATFORMS[a.platform].name} again in Setup.`);
    throw e;
  }
}
