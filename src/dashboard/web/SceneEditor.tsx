import React, { useState } from 'react';
import { EMOTIONS } from '../../core/catalog';
import type { Project, Scene } from '../../core/schema';
import { api } from './api';

const KIND: Record<string, string> = {
  verified: 'From a source',
  analogy: 'Analogy',
  'general-knowledge': 'General knowledge',
};

const Words: React.FC<{ scene: Scene; base: string; busy: boolean; done: () => void; fail: (e: unknown) => void }> = ({
  scene,
  base,
  busy,
  done,
  fail,
}) => {
  const [lines, setLines] = useState(() =>
      scene.lines.map(({ speaker, text, emotion }) => ({ speaker, text, emotion })),
    ),
    speakers = [...new Set(['narrator', ...scene.lines.map((l) => l.speaker), ...scene.characters.map((c) => c.id)])];
  const patch = (i: number, p: Partial<(typeof lines)[number]>) =>
    setLines((all) => all.map((l, k) => (k === i ? { ...l, ...p } : l)));
  return (
    <form
      className="words"
      onSubmit={(e) => {
        e.preventDefault();
        api(`${base}/scenes/${scene.id}/lines`, { lines }, 'PUT').then(done, fail);
      }}
    >
      {lines.map((l, i) => (
        <div key={i} className="wline">
          <select aria-label="Speaker" value={l.speaker} onChange={(e) => patch(i, { speaker: e.target.value })}>
            {speakers.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <select
            aria-label="Feeling"
            value={l.emotion}
            onChange={(e) => patch(i, { emotion: e.target.value as typeof l.emotion })}
          >
            {EMOTIONS.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <button
            type="button"
            className="link"
            disabled={lines.length === 1}
            onClick={() => setLines((all) => all.filter((_, k) => k !== i))}
          >
            Remove line
          </button>
          <textarea aria-label={`Line ${i + 1}`} value={l.text} onChange={(e) => patch(i, { text: e.target.value })} />
        </div>
      ))}
      <div className="acts tight">
        <button className="go" disabled={busy || !lines.some((l) => l.text.trim())}>
          Save words
        </button>
        <button type="button" onClick={done}>
          Cancel
        </button>
        <button
          type="button"
          className="link"
          onClick={() => setLines((all) => [...all, { speaker: 'narrator', text: '', emotion: 'neutral' }])}
        >
          Add a line
        </button>
      </div>
    </form>
  );
};

export const SceneEditor: React.FC<{
  project: Project;
  index: number;
  busy: boolean;
  offline: boolean;
  /** The narrator reads a line differently each time. */
  canRepeat: boolean;
  play: () => void;
  select: (i: number) => void;
  reload: () => void;
  fail: (e: unknown) => void;
}> = ({ project, index, busy, offline, canRepeat, play, select, reload, fail }) => {
  const [writing, setWriting] = useState(false),
    [note, setNote] = useState(''),
    scene = project.scenes[index],
    base = `/api/projects/${project.id}`,
    here = `${base}/scenes/${scene.id}`;
  const act = (request: Promise<unknown>, next?: number) =>
    request.then(() => {
      if (next !== undefined) select(next);
      reload();
      return true;
    }, fail);
  return (
    <section className="detail">
      <div>
        <div className="between">
          <h2>
            Scene {index + 1}: {scene.purpose}
          </h2>
          <div className="tools">
            <button onClick={play}>Play scene</button>
            <button
              aria-label="Move scene earlier"
              title="Move earlier"
              disabled={busy || index === 0}
              onClick={() => act(api(`${here}/move`, { to: index - 1 }), index - 1)}
            >
              ←
            </button>
            <button
              aria-label="Move scene later"
              title="Move later"
              disabled={busy || index === project.scenes.length - 1}
              onClick={() => act(api(`${here}/move`, { to: index + 1 }), index + 1)}
            >
              →
            </button>
            <button disabled={busy} onClick={() => act(api(`${here}/copy`, {}), index + 1)}>
              Copy
            </button>
            <button
              disabled={busy || project.scenes.length === 1}
              onClick={() => act(api(here, undefined, 'DELETE'), Math.max(0, index - 1))}
            >
              Delete
            </button>
          </div>
        </div>
        {writing ? (
          <Words
            scene={scene}
            base={base}
            busy={busy}
            fail={fail}
            done={() => {
              setWriting(false);
              reload();
            }}
          />
        ) : (
          <>
            {scene.lines.map((l, i) => (
              <p key={i} className="line">
                <b>{l.speaker}</b> {l.text}
              </p>
            ))}
            <button className="link" disabled={busy} onClick={() => setWriting(true)}>
              Edit the words
            </button>
            {canRepeat && scene.lines.some((l) => l.speaker === 'narrator') && (
              <>
                {' · '}
                <button
                  className="link"
                  disabled={busy}
                  title="The same words, with another reading"
                  onClick={() => act(api(`${here}/again`, {}))}
                >
                  Say it differently
                </button>
              </>
            )}
          </>
        )}
        <p className="note">{scene.visual}</p>
        {scene.claims.map((c, i) => (
          <p key={i} className="fact">
            <b>{KIND[c.kind]}:</b> {c.text}
            {c.source ? ` (${c.source})` : ''}
          </p>
        ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          act(api(here, { instruction: note })).then((ok) => ok && setNote(''));
        }}
      >
        <label>
          Change only this scene
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Use a kitchen instead, and have the robot burn the toast"
          />
        </label>
        <div className="acts tight">
          <button disabled={busy || offline}>{note.trim() ? 'Apply to this scene' : 'Try a different version'}</button>
        </div>
      </form>
    </section>
  );
};
