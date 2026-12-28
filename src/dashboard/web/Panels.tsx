/** The tabs beside the player. */
import React, { useState } from 'react';
import type { Status, View } from './api';
import { CopyButton, LOOKS, Pick, Slider, VoicePicker } from './parts';
import { Upload } from './Upload';

export interface PanelProps {
  view: View;
  status: Status;
  busy: boolean;
  /** Send a request about this project, then refresh. False if it was refused, so what was typed can stay. */
  run: (path: string, body?: unknown, method?: 'POST' | 'DELETE') => Promise<boolean>;
  fail: (e: unknown) => void;
}
const IDEAS = [
  'Make the opening hook more dramatic',
  'Make the stickman more expressive',
  'Add more humor to the first 30 seconds',
  'Make the background simpler',
  'Increase the subtitle size',
  'Add a funny reaction after the second explanation',
  'Make the entire video more engaging',
];
export const EditPanel: React.FC<PanelProps> = ({ view, status, busy, run }) => {
  const [text, setText] = useState(''),
    { script } = view.project;
  return (
    <>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void run('/edit', { text }).then((ok) => ok && setText(''));
        }}
      >
        <label>
          Tell the studio what to change
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Replace scene 4 with a better visual analogy"
          />
        </label>
        <div className="acts tight">
          <button className="go" disabled={busy || !text.trim()}>
            Make the change
          </button>
        </div>
      </form>
      <div className="ideas">
        {IDEAS.map((x) => (
          <button type="button" className="link" key={x} onClick={() => setText(x)}>
            {x}
          </button>
        ))}
      </div>
      {script.hooks.length > 1 && (
        <>
          <h3>Opening hooks</h3>
          <ul className="plain">
            {script.hooks.map((h, i) => (
              <li key={i} className={i === script.chosenHook ? 'on' : ''}>
                <span>{h.text}</span>
                {i === script.chosenHook ? (
                  <em>In use</em>
                ) : (
                  <button
                    className="link"
                    disabled={busy || status.brain === 'offline'}
                    onClick={() => run(`/hook/${i}`, {})}
                  >
                    Use
                  </button>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
};

export const LookPanel: React.FC<PanelProps> = ({ view, status, busy, run }) => {
  const { settings: st, voices } = view.project,
    set = (patch: object) => void run('/settings', patch),
    ownVoice = Object.values(voices).some((v) => v.provider === 'recording');
  const send = (path: string) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const d = new FormData();
    d.append('file', file);
    e.target.value = '';
    void run(path, d);
  };
  return (
    <div className="set">
      <div className="two">
        <Pick label="Look" value={st.style} options={LOOKS} disabled={busy} onChange={(style) => set({ style })} />
        <Pick
          label="Backgrounds"
          value={st.backgroundDetail}
          options={[
            ['full', 'Detailed'],
            ['simple', 'Simple'],
            ['none', 'None'],
          ]}
          disabled={busy}
          onChange={(backgroundDetail) => set({ backgroundDetail })}
        />
      </div>
      <Slider
        label="Animation speed"
        value={st.tempo}
        min={0.6}
        max={1.8}
        step={0.1}
        disabled={busy}
        onSave={(tempo) => set({ tempo })}
      />
      <Slider
        label="Expressiveness"
        value={st.expressiveness}
        min={0.5}
        max={1.8}
        step={0.1}
        disabled={busy}
        onSave={(expressiveness) => set({ expressiveness })}
      />
      <label className="tick">
        <input
          type="checkbox"
          checked={st.subtitles.show}
          disabled={busy}
          onChange={(e) => set({ subtitles: { show: e.target.checked } })}
        />
        Show subtitles
      </label>
      <Slider
        label="Subtitle size"
        value={st.subtitles.scale}
        min={0.6}
        max={2}
        step={0.1}
        disabled={busy || !st.subtitles.show}
        onSave={(scale) => set({ subtitles: { scale } })}
      />
      <h3>Voice</h3>
      <VoicePicker
        status={status}
        value={st.voice.narrator}
        language={view.project.input.language}
        disabled={busy}
        onChange={(narrator) => set({ voice: { narrator } })}
      />
      <Slider
        label="Speaking speed"
        value={st.voice.speed}
        min={0.7}
        max={1.4}
        step={0.05}
        disabled={busy}
        onSave={(speed) => set({ voice: { speed } })}
      />
      {status.align && (
        <label>
          Use your own voice recording
          <input type="file" accept="audio/*,.m4a" disabled={busy} onChange={send('/recording')} />
        </label>
      )}
      {ownVoice && (
        <button disabled={busy} onClick={() => run('/recording', {}, 'DELETE')}>
          Back to the generated voice
        </button>
      )}
      <h3>Music and effects</h3>
      <Slider
        label="Music"
        value={st.audio.music}
        min={0}
        max={1}
        step={0.05}
        disabled={busy}
        onSave={(music) => set({ audio: { music } })}
      />
      <Slider
        label="Sound effects"
        value={st.audio.sfx}
        min={0}
        max={1.5}
        step={0.1}
        disabled={busy}
        onSave={(sfx) => set({ audio: { sfx } })}
      />
      <label>
        Use your own music
        <input type="file" accept=".mp3,.wav,.m4a,.ogg" disabled={busy} onChange={send('/music')} />
      </label>
      {view.ownMusic && (
        <button disabled={busy} onClick={() => run('/music', {}, 'DELETE')}>
          Back to the studio's music
        </button>
      )}
    </div>
  );
};

export const PublishPanel: React.FC<PanelProps> = ({ view, status, busy, run }) => {
  const { youtube: y, thumbs, project, final, preview } = view,
    file = `/api/projects/${project.id}/file`;
  return (
    <>
      <h3>Thumbnails</h3>
      <div className="thumbs">
        {thumbs.map((t) => (
          <a key={t} href={`${t}&download=1`} title="Download">
            <img src={t} alt="Thumbnail concept" />
          </a>
        ))}
      </div>
      <div className="acts tight">
        <button disabled={busy} onClick={() => run('/thumbnails', { fresh: thumbs.length > 0 })}>
          {thumbs.length ? 'Three new ideas' : 'Draw three thumbnails'}
        </button>
      </div>
      <h3>Title</h3>
      <ul className="plain">
        {[y.title, ...y.altTitles].map((t, i) => (
          <li key={t} className={i ? '' : 'on'}>
            <span>{t}</span>
            {i ? (
              <button className="link" disabled={busy} onClick={() => run('/rename', { title: t })}>
                Use
              </button>
            ) : (
              <em>In use</em>
            )}
          </li>
        ))}
      </ul>
      <div className="acts tight">
        <button disabled={busy || status.brain === 'offline'} onClick={() => run('/packaging', {})}>
          Write new titles, description and tags
        </button>
      </div>
      <h3>Description</h3>
      <textarea readOnly rows={7} aria-label="YouTube description" value={y.description} />
      <h3>Tags</h3>
      <p className="tags">{y.tags.join(', ')}</p>
      <div className="acts tight">
        <CopyButton text={y.title}>Copy title</CopyButton>
        <CopyButton text={y.description}>Copy description</CopyButton>
        <CopyButton text={y.tags.join(', ')}>Copy tags</CopyButton>
      </div>
      {project.shorts.length > 0 && (
        <>
          <h3>Two Shorts from this video</h3>
          {project.shorts.map((s, i) => (
            <details key={s.title} className="short">
              <summary>{s.title}</summary>
              <p>{s.script}</p>
              <div className="acts tight">
                <button disabled={busy} onClick={() => run(`/shorts/${i}`, {})}>
                  Make this Short
                </button>
              </div>
            </details>
          ))}
        </>
      )}
      <Upload view={view} status={status} busy={busy} run={run} />
      <h3>Files</h3>
      <p>
        <a href={`${file}/script.md`} target="_blank" rel="noreferrer">
          Full package (script, sources, checks)
        </a>
        {(final || preview) && (
          <>
            {' · '}
            <a href={`${file}/subtitles.srt?download=1`}>Subtitles (SRT)</a>
          </>
        )}
        {preview && (
          <>
            {' · '}
            <a href={preview.url} target="_blank" rel="noreferrer">
              Preview file{preview.current ? '' : ' (out of date)'}
            </a>
          </>
        )}
      </p>
      <h3>When you upload it yourself</h3>
      <ul className="dots">
        <li>
          {y.forKids
            ? 'This video is written for children, so choose "Yes, it\'s made for kids". Comments and personalised ads are switched off for these videos.'
            : 'Choose "No, it\'s not made for kids" if that is true for this video.'}
        </li>
        <li>
          Check YouTube's current rules on AI disclosure and answer that question truthfully. The description already
          says the video is AI-made.
        </li>
      </ul>
    </>
  );
};

const RESULT = { confirmed: 'pass', common: 'pass', unproven: 'warn', problem: 'fail' } as const;
const ScriptNotes: React.FC<PanelProps> = ({ view: { review: v }, status, busy, run }) => {
  const off = busy || status.brain === 'offline',
    again = (
      <button disabled={off} onClick={() => run('/review', {})}>
        {v ? 'Check the script again' : 'Check the script'}
      </button>
    );
  if (!v)
    return (
      <>
        <h3>Script</h3>
        <p className="note">
          Not checked yet. The studio opens the sources again, looks for every statement in them, and reads the script
          as someone who sees it for the first time. It takes a few minutes and changes nothing.
        </p>
        <div className="acts tight">{again}</div>
      </>
    );
  const is = (state: keyof typeof RESULT) => v.facts.filter((f) => f.state === state),
    wrong = is('problem'),
    unproven = is('unproven'),
    fine = is('confirmed'),
    list = (facts: typeof v.facts) => (
      <ul className="qc">
        {facts.map((f) => (
          <li key={f.scene + f.says} className={RESULT[f.state]}>
            <b>
              Scene {f.n}: {f.says}
            </b>
            <small>
              {f.state === 'confirmed' ? `“${f.quote}” ` : `${f.note} `}
              {/^https?:/.test(f.link) && (
                <a href={f.link} target="_blank" rel="noreferrer">
                  Open the source
                </a>
              )}
            </small>
          </li>
        ))}
      </ul>
    );
  return (
    <>
      <h3>Is it true?</h3>
      <p className="note">
        {wrong.length
          ? `${wrong.length} statement${wrong.length > 1 ? 's are' : ' is'} wrong or too strong.`
          : 'Nothing wrong or too strong was found.'}
        {v.changed.length > 0 && ` Not checked since they changed: scene ${v.changed.join(', ')}.`}
      </p>
      {list(wrong)}
      {unproven.length > 0 && (
        <details>
          <summary>{unproven.length} not proven: look at these yourself</summary>
          {list(unproven)}
        </details>
      )}
      {fine.length > 0 && (
        <details>
          <summary>{fine.length} found in their sources: see the proof</summary>
          {list(fine)}
        </details>
      )}
      <h3>Does it hold attention?</h3>
      <p className="note">
        A first-time viewer (played by Claude) wanted the next scene after {v.strong} of {v.read}. This is an estimate:
        only real viewers can tell.
      </p>
      <ul className="qc">
        {v.weak.map((s) => (
          <li key={s.scene} className="warn">
            <b>Scene {s.n}</b>
            <small>{[s.why, s.lost].filter(Boolean).join(' ')}</small>
          </li>
        ))}
        <li className={v.answered ? 'pass' : 'warn'}>
          <b>{v.answered ? 'What they took away' : "They did not get the title's answer"}</b>
          <small>{v.takeaway}</small>
        </li>
      </ul>
      <div className="acts tight">
        {(v.problems > 0 || v.weak.length > 0 || !v.answered) && (
          <button className="go" disabled={off} onClick={() => run('/review', { fix: true })}>
            Rewrite the weak scenes
          </button>
        )}
        {again}
      </div>
    </>
  );
};
export const CheckPanel: React.FC<PanelProps> = (props) => {
  const { view, busy, run } = props;
  return (
    <>
      <ScriptNotes {...props} />
      <h3>For you to check</h3>
      <ul className="dots">
        {view.ownerCheck
          .filter((t) => !(view.review && /^\[(FACT|UNVERIFIED)\] Scene \d+: "/.test(t)))
          .map((t) => (
            <li key={t}>{t}</li>
          ))}
      </ul>
      {view.project.checks.length > 0 && (
        <>
          <h3>Script checklist</h3>
          <p className="note">Done when the script was written. Later edits are not included.</p>
          <ul className="qc">
            {view.project.checks.map((c) => (
              <li key={c.name} className={c.state === 'look' ? 'warn' : 'pass'}>
                <b>{c.name}</b>
                <small>
                  {c.state === 'fixed' && 'Fixed. '}
                  {c.note}
                </small>
              </li>
            ))}
          </ul>
        </>
      )}
      <h3>Video</h3>
      <p className="note">
        {view.qc ? 'Results of the last check.' : 'Not checked yet.'} Every render is checked automatically.
      </p>
      {view.qc && (
        <ul className="qc">
          {view.qc.checks.map((c) => (
            <li key={c.name} className={c.status}>
              <b>{c.name}</b>
              <small>{c.detail}</small>
            </li>
          ))}
        </ul>
      )}
      <div className="acts tight">
        <button disabled={busy} onClick={() => run('/check', {})}>
          Check now
        </button>
      </div>
    </>
  );
};

export const HistoryPanel: React.FC<PanelProps> = ({ view, busy, run }) => (
  <ul className="plain">
    {[...view.history.entries].reverse().map((e) => (
      <li key={e.version} className={e.version === view.history.cursor ? 'on' : ''}>
        <span>
          {e.note}
          <small>{new Date(e.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</small>
        </span>
        {e.version === view.history.cursor ? (
          <em>Now</em>
        ) : (
          <button className="link" disabled={busy} onClick={() => run(`/restore/${e.version}`, {})}>
            Restore
          </button>
        )}
      </li>
    ))}
  </ul>
);
