import React, { useEffect, useRef, useState } from 'react';
import { CAST } from '../../core/catalog';
import { api, type Channel, type Guide } from './api';
import { Pick } from './parts';

const HOSTS = Object.entries(CAST).map(([k, c]) => [k, `${c.name}: ${c.doc.split('. ')[0]}`] as [string, string]);
const ChannelForm: React.FC<{ saved: Channel; busy: boolean; save: (c: Channel) => Promise<void> }> = ({
  saved,
  busy,
  save,
}) => {
  const [c, setC] = useState(saved);
  const now = JSON.stringify(saved);
  // Compared by content: saving the rules must not wipe what is being typed here.
  useEffect(() => setC(JSON.parse(now)), [now]);
  const field = (k: keyof Channel, label: string, hint: string) => (
    <label>
      {label}
      <input value={c[k]} placeholder={hint} onChange={(e) => setC({ ...c, [k]: e.target.value })} />
    </label>
  );
  const changed = JSON.stringify(c) !== now;
  return (
    <form
      className="channel"
      onSubmit={(e) => {
        e.preventDefault();
        void save(c);
      }}
    >
      <div className="row">
        {field('name', 'Channel name', '')}
        {field('audience', 'Audience', 'adults 18-35 who like self-improvement')}
      </div>
      {field('topics', 'Topics', '')}
      <div className="row">
        <Pick label="Host character" value={c.host} options={HOSTS} onChange={(host) => setC({ ...c, host })} />
        {field('hostName', 'Character name', '')}
      </div>
      {field('personality', 'How the character acts', 'curious, a bit clumsy, never gives up')}
      {field('tone', 'Tone', 'plain, warm, curious')}
      <div className="acts tight">
        <button className="go" disabled={busy || !changed}>
          {changed ? 'Save' : 'Saved'}
        </button>
      </div>
    </form>
  );
};

/** One text the creator can edit, with its own Save button. */
const Editor: React.FC<{
  label: string;
  rows: number;
  saved: string;
  limit: number;
  busy: boolean;
  save: (text: string) => Promise<void>;
  children?: React.ReactNode;
}> = ({ label, rows, saved, limit, busy, save, children }) => {
  const [text, setText] = useState(saved);
  useEffect(() => setText(saved), [saved]);
  const changed = text.trim() !== saved.trim();
  return (
    <>
      <label>
        {label}
        <textarea rows={rows} value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <div className="acts tight">
        <button className="go" disabled={busy || !changed || text.length > limit} onClick={() => save(text)}>
          {changed ? 'Save' : 'Saved'}
        </button>
        {children}
        {text.length > limit * 0.8 && (
          <span className="note">
            {text.length} of {limit} characters
          </span>
        )}
      </div>
    </>
  );
};
export const Style: React.FC<{
  busy: boolean;
  offline: boolean;
  /** Changes when a job finishes, so a newly learned voice appears. */
  done: number;
  fail: (e: unknown) => void;
  onSaved: () => void;
}> = ({ busy, offline, done, fail, onSaved }) => {
  const [guide, setGuide] = useState<Guide | null>(null),
    [sample, setSample] = useState(''),
    [picked, setPicked] = useState(0),
    files = useRef<HTMLInputElement>(null);
  useEffect(() => {
    api<Guide>('/api/style').then(setGuide).catch(fail);
  }, [done, fail]);
  const change = (body: object | undefined, method: 'PUT' | 'DELETE', url = '/api/style') =>
    api<Guide>(url, body, method).then((g) => {
      setGuide(g);
      onSaved();
    }, fail);
  const learn = (e: React.FormEvent) => {
    e.preventDefault();
    const d = new FormData();
    d.append('text', sample);
    for (const f of files.current?.files ?? []) d.append('files', f);
    api('/api/style/learn', d).then(() => {
      setSample('');
      setPicked(0);
      if (files.current) files.current.value = '';
    }, fail);
  };
  if (!guide) return <p className="page">Loading…</p>;
  return (
    <main className="page">
      <h1>My style</h1>
      <p className="lead">Used for every new script, edit and title.</p>
      <section className="box">
        <h2>My channel</h2>
        <ChannelForm saved={guide.channel} busy={busy} save={(channel) => change({ channel }, 'PUT')} />
      </section>
      <section className="box">
        <h2>Script rules</h2>
        <Editor
          label="Every video follows these. Add, change or delete any of them."
          rows={18}
          saved={guide.rules}
          limit={guide.limit}
          busy={busy}
          save={(rules) => change({ rules }, 'PUT')}
        >
          {guide.ownRules && (
            <button disabled={busy} onClick={() => change(undefined, 'DELETE', '/api/style/rules')}>
              Go back to the starter rules
            </button>
          )}
        </Editor>
      </section>
      <section className="box">
        <h2>My voice</h2>
        <p className="note">
          Give the studio something you wrote, such as a blog, letters, scripts or a whole book, and the narrator will
          talk the way you do. Use only your own writing. It is read once and not kept.
        </p>
        {guide.voice && (
          <Editor
            label="How the studio thinks you sound. Correct anything that is wrong."
            rows={14}
            saved={guide.voice}
            limit={guide.limit}
            busy={busy}
            save={(voice) => change({ voice }, 'PUT')}
          >
            <button disabled={busy} onClick={() => change({ voice: '' }, 'PUT')}>
              Forget my voice
            </button>
          </Editor>
        )}
        <form onSubmit={learn} className="learn">
          <label>
            {guide.voice ? 'Learn again from other writing' : 'Paste your writing, at least 300 words'}
            <textarea rows={6} value={sample} onChange={(e) => setSample(e.target.value)} />
          </label>
          <label>
            Or choose files
            <input
              ref={files}
              type="file"
              multiple
              accept=".pdf,.docx,.md,.txt,.html"
              onChange={(e) => setPicked(e.target.files?.length ?? 0)}
            />
          </label>
          <div className="acts tight">
            <button disabled={busy || offline || (!sample.trim() && !picked)}>Learn my voice</button>
            {offline && <span className="note">This needs Claude. Connect it in Setup.</span>}
          </div>
        </form>
      </section>
    </main>
  );
};
