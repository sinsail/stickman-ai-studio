import React, { useState } from 'react';
import { APPROACHES } from '../../storytelling/formats';
import { api, type Pitch, type Status } from './api';
import { GoesOnline } from './Upload';

/** Stage 1: nothing is made until the owner has chosen. */
export const PitchPanel: React.FC<{
  pitch: Pitch;
  busy: boolean;
  accounts: Status['accounts'];
  fail: (e: unknown) => void;
  reload: () => void;
  built: () => void;
}> = ({ pitch, busy, accounts, fail, reload, built }) => {
  const [angle, setAngle] = useState(pitch.best),
    [title, setTitle] = useState(pitch.titles[0]),
    [own, setOwn] = useState(''),
    [render, setRender] = useState(true),
    best = angle === pitch.best;
  const build = (e: React.FormEvent) => {
    e.preventDefault();
    api('/api/pitch/build', { angle, title: own.trim() || (best ? title : ''), render }).then(built, fail);
  };
  return (
    <form className="new pitch" onSubmit={build}>
      <h1>Choose your angle</h1>
      <p className="lead">{pitch.input.topic.split('\n')[0]}</p>
      <fieldset>
        <legend>Three ways to tell it</legend>
        {pitch.angles.map((a, i) => (
          <label key={i} className={`option ${i === angle ? 'on' : ''}`}>
            <input type="radio" name="angle" checked={i === angle} onChange={() => setAngle(i)} />
            <span>
              <b>{APPROACHES[a.approach]}</b>
              {i === pitch.best && <em>Our pick</em>}
              <span>{a.angle}</span>
              <small>Answers: {a.question}</small>
            </span>
          </label>
        ))}
      </fieldset>
      <p className="note">{pitch.why}</p>
      <fieldset>
        <legend>Title</legend>
        {best ? (
          pitch.titles.map((t) => (
            <label key={t} className="tick">
              <input
                type="radio"
                name="title"
                checked={!own.trim() && t === title}
                onChange={() => (setTitle(t), setOwn(''))}
              />
              {t}
            </label>
          ))
        ) : (
          <p className="note">The titles were written for our pick. This angle gets its own once the script is done.</p>
        )}
        <label className="own">
          Or your own title
          <input value={own} maxLength={100} onChange={(e) => setOwn(e.target.value)} />
        </label>
      </fieldset>
      {pitch.sources.length > 0 && (
        <details>
          <summary>Main sources ({pitch.sources.length})</summary>
          <ul className="dots">
            {pitch.sources.map((s, i) => (
              <li key={i}>
                {/^https?:/.test(s.url) ? (
                  <a href={s.url} target="_blank" rel="noreferrer">
                    {s.title || s.url}
                  </a>
                ) : (
                  s.title
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
      <div className="acts">
        <button className="go big" disabled={busy}>
          Make this video
        </button>
        <label className="tick">
          <input type="checkbox" checked={render} onChange={(e) => setRender(e.target.checked)} />
          Render the MP4 too
        </label>
        {render && <GoesOnline accounts={accounts} />}
        <button
          type="button"
          className="link"
          disabled={busy}
          onClick={() => api('/api/pitch', undefined, 'DELETE').then(reload, fail)}
        >
          Drop it and start again
        </button>
      </div>
    </form>
  );
};
