/** Send the approved video to the connected accounts. */
import React, { useState } from 'react';
import type { PanelProps } from './Panels';
import { Choice, Pick } from './parts';

export const PLATFORM = { youtube: 'YouTube', tiktok: 'TikTok', facebook: 'Facebook', instagram: 'Instagram' } as const;
const STATE = { private: 'Private', unlisted: 'Unlisted', public: 'Public', draft: 'Draft' } as const;
type Seen = 'private' | 'unlisted' | 'public';
/** What will really happen, in the words of each platform. */
const effect = (platform: keyof typeof PLATFORM, seen: Seen) => {
  if (platform === 'tiktok') return 'Goes to your TikTok inbox. You finish and post it in the app.';
  if (platform === 'instagram')
    return seen === 'public' ? 'Everyone sees it at once.' : 'Has no private uploads. Choose Public first.';
  if (platform === 'facebook')
    return seen === 'public' ? 'Everyone sees it at once.' : 'Waits as a draft on your Page.';
  return {
    private: 'Only you can see it.',
    unlisted: 'Only people with the link.',
    public: 'Everyone sees it at once.',
  }[seen];
};
export const Upload: React.FC<Omit<PanelProps, 'fail' | 'reload'>> = ({ view, status, busy, run }) => {
  const [chosen, setChosen] = useState<string[]>([]),
    [seen, setSeen] = useState<Seen>('private'),
    [ai, setAi] = useState(true),
    [again, setAgain] = useState(false),
    [thumbnail, setThumbnail] = useState('1');
  const ready = view.project.status === 'approved' && view.final?.current,
    { accounts } = status,
    // Instagram cannot stay ticked when the choice goes back to private.
    picked = accounts.filter((a) => chosen.includes(a.id) && (a.platform !== 'instagram' || seen === 'public')),
    open = picked.filter((a) => seen === 'public' && a.platform !== 'tiktok');
  const send = async () => {
    const names = open.map((a) => `${a.name} (${PLATFORM[a.platform]})`).join(', ');
    if (open.length && !confirm(`Everyone will be able to see this video on: ${names}. Upload it now?`)) return;
    if (
      await run('/upload', {
        accounts: picked.map((a) => a.id),
        visibility: seen,
        ai,
        again,
        thumbnail: Number(thumbnail),
      })
    )
      setChosen([]);
  };
  return (
    <>
      <h3>Upload</h3>
      {view.uploads.length > 0 && (
        <ul className="plain">
          {view.uploads.map((u) => (
            <li key={u.account + u.at}>
              <span>
                <a href={u.link} target="_blank" rel="noreferrer">
                  {PLATFORM[u.platform]}: {u.name}
                </a>
                {u.note && <small> {u.note}</small>}
              </span>
              <em>{STATE[u.state]}</em>
            </li>
          ))}
        </ul>
      )}
      {!accounts.length ? (
        <p className="note">
          No accounts are connected. <a href="#setup">Connect YouTube, Facebook, Instagram or TikTok in Setup.</a>
        </p>
      ) : !ready ? (
        <p className="note">Render the final video, watch it and approve it. Then you can upload it here.</p>
      ) : (
        <>
          <Choice
            label="Who can see it"
            value={seen}
            options={[
              ['private', 'Private'],
              ['unlisted', 'Unlisted'],
              ['public', 'Public'],
            ]}
            onChange={(v) => setSeen(v as Seen)}
          />
          <div className="uploads">
            {accounts.map((a) => {
              const off = a.platform === 'instagram' && seen !== 'public';
              return (
                <label className="tick" key={a.id}>
                  <input
                    type="checkbox"
                    disabled={busy || off}
                    checked={picked.includes(a)}
                    onChange={(e) => setChosen(e.target.checked ? [...chosen, a.id] : chosen.filter((x) => x !== a.id))}
                  />
                  <span>
                    {PLATFORM[a.platform]}: {a.name}
                    <br />
                    <small>{effect(a.platform, seen)}</small>
                  </span>
                </label>
              );
            })}
            {view.project.settings.format === 'long' && picked.some((a) => a.platform === 'youtube') && (
              <Pick
                label="Thumbnail for YouTube"
                value={thumbnail}
                options={[1, 2, 3].map((n) => [String(n), `Number ${n}`])}
                onChange={setThumbnail}
              />
            )}
            <label className="tick">
              <input type="checkbox" checked={ai} onChange={(e) => setAi(e.target.checked)} />
              Ask YouTube and Instagram to label it as made with AI
            </label>
            {view.uploads.length > 0 && (
              <label className="tick">
                <input type="checkbox" checked={again} onChange={(e) => setAgain(e.target.checked)} />
                Send it again, even where it already is
              </label>
            )}
          </div>
          <div className="acts tight">
            <button className="go" disabled={busy || !picked.length} onClick={send}>
              {open.length ? 'Upload and make public' : 'Upload'}
            </button>
          </div>
        </>
      )}
    </>
  );
};

/** Says it before the work starts: this video will go online by itself. */
export const GoesOnline: React.FC<{ accounts: PanelProps['status']['accounts'] }> = ({ accounts }) => {
  const to = accounts.filter((a) => a.rule.startsWith('rendered'));
  if (!to.length) return null;
  return (
    <p className="note">
      The finished video is uploaded by itself to{' '}
      {to
        .map(
          (a) =>
            `${a.name} on ${PLATFORM[a.platform]} (${a.rule.endsWith('public') ? 'public' : a.platform === 'youtube' ? 'private' : 'draft'})`,
        )
        .join(', ')}
      . <a href="#setup">Change this in Setup.</a>
    </p>
  );
};
