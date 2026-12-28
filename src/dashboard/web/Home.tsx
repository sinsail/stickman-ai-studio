import { type Language, LANGUAGES } from '../../core/language';
import React, { useRef, useState } from 'react';
import { api, STATUS, type Draft, type Job, type Row, type IdeaList, type Pitch, type Status } from './api';
import type { Age } from '../../storytelling/audience';
import { PitchPanel } from './PitchPanel';
import { AGE_OPTIONS, Ideas } from './Ideas';
import { Choice, LOOKS, Pick, VoicePicker } from './parts';

const LENGTHS: Record<string, [string, string][]> = {
  short: [
    ['30', '30 seconds'],
    ['60', '60 seconds'],
  ],
  long: [
    ['60', '1 minute'],
    ['180', '3 minutes'],
    ['300', '5 minutes'],
    ['480', '8 minutes'],
    ['600', '10 minutes'],
    ['900', '15 minutes'],
    ['1200', '20 minutes'],
  ],
};
interface Shared {
  status: Status;
  busy: boolean;
  fail: (e: unknown) => void;
  open: (id: string) => void;
}
/** What was typed, kept while the studio works, so a failed or dropped pitch does not cost it. */
let typed: Record<string, string> | null = null;
const NewVideo: React.FC<Shared & { ideas: IdeaList | null }> = ({ status, busy, fail, open, ideas }) => {
  const [f, setF] = useState({
      topic: '',
      url: '',
      format: 'long',
      duration: '480',
      language: 'en',
      age: 'everyone',
      audience: '',
      take: '',
      tone: '',
      complexity: 'simple',
      style: 'classic',
      narrator: status.lifelike.installed ? status.lifelike.voices[0] : '',
      render: 'true',
      ...typed,
    }),
    [picked, setPicked] = useState(0),
    files = useRef<HTMLInputElement>(null),
    offline = status.brain === 'offline',
    hasSource = Boolean(f.url.trim() || picked);
  const set = (k: keyof typeof f) => (v: string) => setF((s) => ({ ...s, [k]: v }));
  const type = (k: keyof typeof f) => (e: { target: { value: string } }) => set(k)(e.target.value);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    typed = f;
    const d = new FormData();
    for (const [k, v] of Object.entries(f)) d.append(k, v.trim());
    for (const x of files.current?.files ?? []) d.append('files', x);
    // With Claude, every video starts with a pitch and waits for your choice.
    api(offline ? '/api/create' : '/api/pitch', d).catch(fail);
  };
  return (
    <form className="new" onSubmit={submit}>
      <h1>What should the stickmen explain?</h1>
      <textarea
        className="topic"
        aria-label="Topic"
        value={f.topic}
        onChange={type('topic')}
        placeholder="Explain how ChatGPT actually works."
      />
      <Ideas
        list={ideas}
        topics={status.channel.topics}
        age={f.age as Age}
        setAge={set('age')}
        format={f.format as 'short' | 'long'}
        disabled={busy || offline}
        fail={fail}
        use={(topic) => {
          set('topic')(topic);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
      />
      <div className="row">
        <label>
          Article link (optional)
          <input type="url" value={f.url} onChange={type('url')} placeholder="https://" />
        </label>
        <label>
          Source files (optional)
          <input
            ref={files}
            type="file"
            multiple
            accept=".pdf,.docx,.md,.txt,.html"
            onChange={(e) => setPicked(e.target.files?.length ?? 0)}
          />
        </label>
      </div>
      <div className="row">
        <Choice
          label="Format"
          value={f.format}
          options={[
            ['short', 'Short, vertical'],
            ['long', 'Widescreen'],
          ]}
          onChange={(v) => setF((s) => ({ ...s, format: v, duration: v === 'short' ? '60' : '480' }))}
        />
        <Pick
          label="Language"
          value={f.language}
          options={Object.entries(LANGUAGES)}
          onChange={(language) =>
            setF((s) => ({
              ...s,
              language,
              narrator: language === 'en' && status.lifelike.installed ? status.lifelike.voices[0] : '',
            }))
          }
        />
        <Pick label="Length" value={f.duration} options={LENGTHS[f.format]} onChange={set('duration')} />
      </div>
      <div className="row">
        <Pick label="Age group" value={f.age} options={AGE_OPTIONS} onChange={set('age')} />
        <Pick label="Look" value={f.style} options={LOOKS} onChange={set('style')} />
        <VoicePicker status={status} value={f.narrator} language={f.language as Language} onChange={set('narrator')} />
      </div>
      {f.language === 'ne' && !status.nepali.installed && (
        <p className="note">
          Nepali needs its own free voices. <a href="#setup">Install them in Setup</a> first.
        </p>
      )}
      <label className="take">
        Your own take (optional)
        <textarea
          value={f.take}
          onChange={type('take')}
          placeholder="Your opinion, a story that happened to you, a joke, the example you always use"
        />
      </label>
      <p className="note">
        {status.channel.missing.length > 0 && (
          <>Not filled in yet: {status.channel.missing.join(', ')}. Until then the narrator stays neutral. </>
        )}
        Every script follows your rules{status.voice ? ' and sounds like you' : ''}. Change them in{' '}
        <a href="#style">My style</a>.
      </p>
      <details>
        <summary>More about the audience, tone and depth</summary>
        <div className="row">
          <label>
            More about them
            <input
              value={f.audience}
              onChange={type('audience')}
              placeholder={status.channel.audience || 'curious beginners'}
            />
          </label>
          <label>
            Tone
            <input value={f.tone} onChange={type('tone')} placeholder={status.channel.tone} />
          </label>
          <Pick
            label="Depth"
            value={f.complexity}
            options={[
              ['simple', 'Simple'],
              ['medium', 'Medium'],
              ['deep', 'Deep'],
            ]}
            onChange={set('complexity')}
          />
        </div>
      </details>
      <div className="acts">
        <button className="go big" disabled={busy || (!f.topic.trim() && !hasSource) || (offline && !hasSource)}>
          {offline ? 'Make the video' : 'Show me three angles'}
        </button>
        {offline ? (
          <label className="tick">
            <input
              type="checkbox"
              checked={f.render === 'true'}
              onChange={(e) => set('render')(String(e.target.checked))}
            />
            Render the MP4 too
          </label>
        ) : (
          <span className="note">Nothing is made until you choose one.</span>
        )}
        {status.sample && (
          <button
            type="button"
            className="link"
            disabled={busy}
            onClick={() => api<{ id: string }>('/api/sample', {}).then((r) => open(r.id), fail)}
          >
            Open the sample video
          </button>
        )}
      </div>
    </form>
  );
};

const Progress: React.FC<{ job: Job; stop: () => void }> = ({ job, stop }) => (
  <main className="page log">
    <h1>{job.label}</h1>
    <ol>
      {job.log.map((l, i) => (
        <li key={i} className={l.level}>
          {l.message}
        </li>
      ))}
    </ol>
    <div className="acts">
      <button onClick={stop}>Stop</button>
      <span className="note">You can close this page. The studio keeps working while its window is open.</span>
    </div>
  </main>
);

export const Home: React.FC<
  Shared & {
    rows: Row[];
    drafts: Draft[];
    ideas: IdeaList | null;
    pitch: Pitch | null;
    job: Job | null;
    stop: () => void;
    reload: () => void;
    trash: (r: Row) => void;
  }
> = ({ rows, drafts, ideas, pitch, job, stop, reload, trash, ...shared }) => {
  const { status, busy, fail, open } = shared,
    [render, setRender] = useState(true);
  if (busy && job && !job.projectId && !job.inline) return <Progress job={job} stop={stop} />;
  const missing = status.checks.filter((c) => c.state === 'missing');
  return (
    <div className="home">
      {missing.length > 0 && (
        <div className="need" role="status">
          <span>
            <b>Finish setting up:</b> {missing.map((c) => c.name.toLowerCase()).join(', ')} missing.
          </span>
          <a className="button" href="#setup">
            Open setup
          </a>
        </div>
      )}
      {drafts.length > 0 && (
        <section className="page unfinished">
          <h2>Unfinished videos</h2>
          <ul>
            {drafts.map((d) => (
              <li key={d.id}>
                <div>
                  <b>{d.input.topic || d.input.url || 'From your files'}</b>
                  <p className="note">{d.error ?? 'The studio was closed before it finished.'}</p>
                </div>
                <button disabled={busy} onClick={() => api(`/api/drafts/${d.id}/resume`, { render }).catch(fail)}>
                  Carry on
                </button>
                <button
                  className="link"
                  disabled={busy}
                  onClick={() =>
                    confirm('Throw this unfinished video away? What Claude already wrote for it is lost.') &&
                    api(`/api/drafts/${d.id}`, undefined, 'DELETE').then(reload, fail)
                  }
                >
                  Discard
                </button>
              </li>
            ))}
          </ul>
          <label className="tick">
            <input type="checkbox" checked={render} onChange={(e) => setRender(e.target.checked)} />
            Render the MP4 too
          </label>
        </section>
      )}
      {pitch ? (
        <PitchPanel
          key={pitch.at}
          {...{ pitch, busy, fail, reload }}
          accounts={status.accounts}
          built={() => (typed = null)}
        />
      ) : (
        <NewVideo {...shared} ideas={ideas} />
      )}
      {rows.length > 0 && (
        <section className="library">
          <h2>Your videos</h2>
          <ul>
            {rows.map((r) => (
              <li key={r.id}>
                <button className="card" onClick={() => open(r.id)}>
                  <span className="pic">{r.picture ? <img src={r.picture} alt="" /> : <i>{r.title}</i>}</span>
                  <b>{r.title}</b>
                  <small>
                    {r.format === 'short' ? 'Short' : 'Widescreen'} · {r.scenes} scenes · {STATUS[r.status]}
                  </small>
                </button>
                <div className="acts tight">
                  <button
                    className="link"
                    disabled={busy}
                    onClick={() => api(`/api/projects/${r.id}/copy`, {}).then(reload, fail)}
                  >
                    Copy
                  </button>
                  <button className="link" disabled={busy} onClick={() => trash(r)}>
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
};
