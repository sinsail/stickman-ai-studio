import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Player, Thumbnail, type PlayerRef } from '@remotion/player';
import { DIMENSIONS } from '../../core/schema';
import { resolveVideo } from '../../animation-engine/resolve';
import { VideoComposition } from '../../remotion/Root';
import { api, clock, STATUS, type Status, type View } from './api';
import { CheckPanel, EditPanel, HistoryPanel, LookPanel, PublishPanel, type PanelProps } from './Panels';
import { SceneEditor } from './SceneEditor';

const TABS = {
  edit: ['Edit', EditPanel],
  look: ['Look', LookPanel],
  publish: ['Publish', PublishPanel],
  checks: ['Checks', CheckPanel],
  history: ['Versions', HistoryPanel],
} as const satisfies Record<string, [string, React.FC<PanelProps>]>;
type Tab = keyof typeof TABS;

/** The render, watch, download, approve steps, always in sight. */
const FinishBar: React.FC<{
  view: View;
  busy: boolean;
  accounts: Status['accounts'];
  run: PanelProps['run'];
  fail: PanelProps['fail'];
}> = ({ view, busy, accounts, run, fail }) => {
  const { final, qc, project } = view,
    approved = project.status === 'approved',
    fresh = Boolean(final?.current),
    goes = (stage: string) =>
      accounts.some((a) => a.rule.startsWith(stage) && !view.uploads.some((u) => u.account === a.id));
  return (
    <div className="finish">
      <button
        disabled={busy || view.history.entries[0]?.version === view.history.cursor}
        onClick={() => run('/undo', {})}
      >
        Undo
      </button>
      <button disabled={busy || !view.canRedo} onClick={() => run('/redo', {})}>
        Redo
      </button>
      {!fresh && (
        <>
          <button disabled={busy} onClick={() => run('/render', { quality: 'preview' })}>
            Quick preview
          </button>
          <button className="go" disabled={busy} onClick={() => run('/render', { quality: 'final' })}>
            {goes('rendered') ? 'Render and upload' : 'Render final video'}
          </button>
        </>
      )}
      {final && (
        <>
          {fresh && (
            <a className="button" href={final.url} target="_blank" rel="noreferrer">
              Watch
            </a>
          )}
          <a className="button" href={`${final.url}&download=1`}>
            {fresh ? `Download MP4 (${final.mb} MB)` : 'Download the older render'}
          </a>
        </>
      )}
      {fresh &&
        (approved ? (
          <button onClick={() => api('/api/open-folder', {}).catch(fail)}>Approved. Show in folder</button>
        ) : (
          <button className="go" disabled={busy || qc?.ok === false} onClick={() => run('/approve', {})}>
            {goes('approved') ? 'I watched it, approve and upload' : 'I watched it, approve'}
          </button>
        ))}
    </div>
  );
};

const Title: React.FC<{ view: View; busy: boolean; run: PanelProps['run']; meta: string }> = ({
  view,
  busy,
  run,
  meta,
}) => {
  const { title } = view.project.script,
    [draft, setDraft] = useState<string | null>(null);
  return (
    <div>
      {draft === null ? (
        <h1>
          {title}{' '}
          <button className="link" disabled={busy} onClick={() => setDraft(title)}>
            Rename
          </button>
        </h1>
      ) : (
        <form
          className="rename"
          onSubmit={(e) => {
            e.preventDefault();
            void run('/rename', { title: draft }).then((ok) => ok && setDraft(null));
          }}
        >
          <input
            aria-label="Title"
            autoFocus
            maxLength={120}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
          <button disabled={!draft.trim()}>Save</button>
          <button type="button" onClick={() => setDraft(null)}>
            Cancel
          </button>
        </form>
      )}
      <p>{meta}</p>
    </div>
  );
};

export const Studio: React.FC<{
  view: View;
  status: Status;
  busy: boolean;
  changed: string[];
  reload: () => void;
  fail: (e: unknown) => void;
}> = ({ view, status, busy, changed, reload, fail }) => {
  const p = view.project,
    { scenes, settings, voices } = p,
    base = `/api/projects/${p.id}`,
    video = useMemo(() => resolveVideo({ scenes, settings, voices }), [scenes, settings, voices]),
    size = DIMENSIONS[settings.format],
    tall = size.height > size.width,
    player = useRef<PlayerRef>(null),
    stopAt = useRef<number | null>(null),
    [selected, select] = useState(0),
    [tab, setTab] = useState<Tab>('edit'),
    index = Math.min(selected, scenes.length - 1);

  // A new address whenever the sound would differ, so the browser fetches it again.
  const soundKey = useMemo(
    () =>
      [...JSON.stringify([scenes, settings, Object.values(voices).map((v) => v.hash), view.ownMusic])].reduce(
        (h, c) => (h * 31 + c.charCodeAt(0)) | 0,
        7,
      ),
    [scenes, settings, voices, view.ownMusic],
  );
  const input = useMemo(
    () => ({
      project: { scenes, settings, voices },
      audio: scenes.every((s) => voices[s.id]) ? `${base}/sound?v=${soundKey}` : undefined,
    }),
    [scenes, settings, voices, base, soundKey],
  );
  const run = useCallback<PanelProps['run']>(
    (path, body = {}, method) =>
      api(base + path, body, method).then(
        () => (reload(), true),
        (e) => (fail(e), false),
      ),
    [base, reload, fail],
  );
  const jump = useCallback(
    (i: number) => {
      stopAt.current = null;
      select(i);
      player.current?.seekTo(video.starts[i] + 12);
    },
    [video],
  );
  const playScene = () => {
    player.current?.seekTo(video.starts[index]);
    stopAt.current = video.starts[index] + video.scenes[index].frames - 1;
    player.current?.play();
  };

  useEffect(() => {
    const q = player.current;
    if (!q) return;
    const onFrame = ({ detail }: { detail: { frame: number } }) => {
      if (!q.isPlaying()) return;
      if (stopAt.current !== null && detail.frame >= stopAt.current) {
        stopAt.current = null;
        q.pause();
        return;
      }
      let k = 0;
      while (k + 1 < video.starts.length && video.starts[k + 1] <= detail.frame) k++;
      select(k);
    };
    q.addEventListener('frameupdate', onFrame);
    return () => q.removeEventListener('frameupdate', onFrame);
  }, [video]);
  // After an edit, show the first scene that changed.
  const shown = useRef<string[]>([]);
  useEffect(() => {
    if (shown.current === changed) return;
    shown.current = changed;
    const i = scenes.findIndex((s) => s.id === changed[0]);
    if (i >= 0) jump(i);
  }, [changed, scenes, jump]);

  const height = tall ? 132 : 90,
    Panel = TABS[tab][1],
    shared = {
      component: VideoComposition,
      durationInFrames: video.frames,
      fps: settings.fps,
      compositionWidth: size.width,
      compositionHeight: size.height,
    };
  return (
    <div className="studio">
      <div className="head">
        <Title
          view={view}
          busy={busy}
          run={run}
          meta={`${clock(video.seconds)} · ${scenes.length} scenes · ${tall ? 'vertical Short' : 'widescreen'} · ${view.final && !view.final.current ? 'Changed since the last render' : STATUS[p.status]}`}
        />
        <FinishBar view={view} busy={busy} accounts={status.accounts} run={run} fail={fail} />
      </div>
      <main>
        <div className="stage">
          <Player
            {...shared}
            ref={player}
            inputProps={input}
            controls
            clickToPlay
            acknowledgeRemotionLicense
            style={tall ? { height: 'min(64vh, 720px)' } : { width: '100%' }}
          />
        </div>
        <div className="strip">
          {scenes.map((s, i) => (
            <button
              key={s.id}
              className={`sc${changed.includes(s.id) ? ' new' : ''}`}
              aria-pressed={i === index}
              aria-label={`Scene ${i + 1}, ${s.purpose}`}
              onClick={() => jump(i)}
            >
              <Thumbnail
                {...shared}
                inputProps={{ project: input.project }}
                frameToDisplay={Math.round(video.starts[i] + video.scenes[i].frames * 0.62)}
                style={{ height, width: Math.round((height * size.width) / size.height) }}
              />
              <span>
                {i + 1}
                <em>{clock(video.starts[i] / settings.fps)}</em>
              </span>
            </button>
          ))}
        </div>
        <SceneEditor
          key={scenes[index].id}
          project={p}
          index={index}
          busy={busy}
          offline={status.brain === 'offline'}
          play={playScene}
          select={select}
          reload={reload}
          fail={fail}
          canRepeat={
            p.input.language === 'en' &&
            (status.elevenlabs || ['my-voice', ...status.lifelike.voices].includes(settings.voice.narrator))
          }
        />
      </main>
      <aside className="box">
        <div className="tabs" role="tablist" aria-label="Tools">
          {(Object.keys(TABS) as Tab[]).map((k) => (
            <button key={k} role="tab" aria-selected={k === tab} onClick={() => setTab(k)}>
              {TABS[k][0]}
              {k === 'checks' && view.qc && !view.qc.ok ? ' (!)' : ''}
            </button>
          ))}
        </div>
        <div role="tabpanel">
          <Panel view={view} status={status} busy={busy} run={run} fail={fail} />
        </div>
      </aside>
    </div>
  );
};
