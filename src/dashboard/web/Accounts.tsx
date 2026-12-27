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
  return (
    <section className="box">
      <h2>Upload to your channels (optional)</h2>
      <p className="note">
        Connect as many channels as you like. Only videos you have watched and approved can be uploaded.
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
                {a.platform === 'instagram' ? (
                  <small>Always waits for your click, because Instagram has no drafts.</small>
                ) : (
                  <label className="tick">
                    <input
                      type="checkbox"
                      checked={a.auto}
                      disabled={busy}
                      onChange={(e) =>
                        api<Status>(url(a), { auto: e.target.checked }, 'PUT').then(onStatus).catch(fail)
                      }
                    />
                    Upload by itself when I approve a video ({a.platform === 'youtube' ? 'private' : 'as a draft'})
                  </label>
                )}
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
