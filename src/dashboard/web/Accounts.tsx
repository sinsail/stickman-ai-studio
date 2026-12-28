/** Connect the channels videos can be uploaded to. */
import React, { useEffect, useState } from 'react';
import { api, errorText, type PublicAccount, type Status } from './api';
import { CopyButton } from './parts';
import { PLATFORM } from './Upload';

const LOGIN = {
  youtube: {
    title: 'YouTube',
    keys: [
      ['YOUTUBE_CLIENT_ID', 'Client ID'],
      ['YOUTUBE_CLIENT_SECRET', 'Client secret'],
    ],
    where: ['https://console.cloud.google.com/', 'Google Cloud Console'],
    hint: 'Uploads arrive as private, unlisted or public: your choice each time.',
  },
  meta: {
    title: 'Facebook and Instagram',
    keys: [
      ['META_APP_ID', 'App ID'],
      ['META_APP_SECRET', 'App secret'],
    ],
    where: ['https://developers.facebook.com/apps/', 'Meta for Developers'],
    hint: 'You need a Facebook Page. Instagram must be a professional account that is linked to that Page.',
  },
  tiktok: {
    title: 'TikTok',
    keys: [
      ['TIKTOK_CLIENT_KEY', 'Client key'],
      ['TIKTOK_CLIENT_SECRET', 'Client secret'],
    ],
    where: ['https://developers.tiktok.com/', 'TikTok for Developers'],
    hint: 'Videos arrive as a draft in your TikTok inbox, and you post them from the app.',
  },
} as const;

type Rule = PublicAccount['rule'];
const choices = (platform: PublicAccount['platform']): [Rule, string][] => {
  const hidden = platform === 'youtube' ? 'Private' : 'Draft',
    all: [Rule, string][] = [
      ['ask', 'Only when I press Upload'],
      ['approved-private', `${hidden}, after I approve`],
      ['approved-public', 'Public, after I approve'],
      ['rendered-private', `${hidden}, without approval`],
      ['rendered-public', 'Public, without approval'],
    ];
  return all.filter(
    ([rule]) =>
      !(platform === 'instagram' && rule.endsWith('private')) && !(platform === 'tiktok' && rule.endsWith('public')),
  );
};
type Shared = { busy: boolean; onStatus: (s: Status) => void };
const Login: React.FC<Shared & { login: Status['logins'][number] }> = ({ login, busy, onStatus }) => {
  const { title, keys, where, hint } = LOGIN[login.id],
    [values, setValues] = useState<Record<string, string>>({}),
    [error, setError] = useState('');
  const save = (body: Record<string, string>) =>
    api<Status>('/api/setup/keys', body).then(
      (s) => {
        onStatus(s);
        setValues({});
        setError('');
      },
      (e) => setError(errorText(e)),
    );
  return (
    <details className="short">
      <summary>
        {title} {login.keys && <em>(app keys saved)</em>}
      </summary>
      <p className="note">{hint}</p>
      {login.keys && (
        <div className="acts tight">
          <a className="button go" href={`/api/accounts/${login.id}/start`}>
            Connect an account
          </a>
          <button className="link" disabled={busy} onClick={() => save(Object.fromEntries(keys.map(([k]) => [k, ''])))}>
            Remove app keys
          </button>
        </div>
      )}
      {!login.keys && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void save(values);
          }}
        >
          <p className="note">
            Make a free app at{' '}
            <a href={where[0]} target="_blank" rel="noreferrer">
              {where[1]}
            </a>
            , then paste its two keys here. The file docs/UPLOADING.md shows every step.
          </p>
          <p className="note">
            When it asks for a redirect address, use: <code>{login.redirect}</code>
          </p>
          <CopyButton text={login.redirect}>Copy address</CopyButton>
          {keys.map(([k, label]) => (
            <label key={k}>
              {label}
              <input
                type="password"
                autoComplete="off"
                value={values[k] ?? ''}
                onChange={(e) => setValues({ ...values, [k]: e.target.value })}
              />
            </label>
          ))}
          <div className="acts tight">
            <button disabled={busy || keys.some(([k]) => !values[k]?.trim())}>Save</button>
          </div>
        </form>
      )}
      {error && <p className="err">{error}</p>}
    </details>
  );
};
export const Accounts: React.FC<Shared & { status: Status; fail: (e: unknown) => void }> = ({
  status,
  busy,
  onStatus,
  fail,
}) => {
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);
  // What the sign-in that just ended has to say.
  useEffect(() => {
    api<{ ok: boolean; text: string } | null>('/api/accounts/news')
      .then((n) => n && setSaid(n))
      .catch(() => {});
  }, []);
  const url = (a: PublicAccount) => `/api/accounts/${encodeURIComponent(a.id)}`;
  const setRule = (a: PublicAccount, rule: Rule) => {
    if (
      rule === 'rendered-public' &&
      !confirm(
        `From now on, every new video goes public on ${a.name} as soon as it is finished, before you have seen it. Turn this on?`,
      )
    )
      return;
    api<Status>(url(a), { rule }, 'PUT').then(onStatus).catch(fail);
  };
  return (
    <section className="box">
      <h2>Upload to your channels (optional)</h2>
      <p className="note">
        Connect as many channels as you like, and choose for each one when it gets your videos. A video that fails its
        checks, or where the fact check finds something wrong, always waits for you.
      </p>
      {said && (
        <p role="status" className={said.ok ? 'good' : 'err'}>
          {said.text}
        </p>
      )}
      {status.accounts.length > 0 && (
        <ul className="plain">
          {status.accounts.map((a) => (
            <li key={a.id}>
              <span>
                {PLATFORM[a.platform]}: {a.name}
                <br />
                <select
                  aria-label={`When videos go to ${a.name}`}
                  value={a.rule}
                  disabled={busy}
                  onChange={(e) => setRule(a, e.target.value as Rule)}
                >
                  {choices(a.platform).map(([rule, words]) => (
                    <option key={rule} value={rule}>
                      {words}
                    </option>
                  ))}
                </select>
              </span>
              <button
                className="link"
                disabled={busy}
                onClick={() => api<Status>(url(a), undefined, 'DELETE').then(onStatus).catch(fail)}
              >
                Disconnect
              </button>
            </li>
          ))}
        </ul>
      )}
      {status.logins.map((l) => (
        <Login key={l.id} login={l} busy={busy} onStatus={onStatus} />
      ))}
    </section>
  );
};
