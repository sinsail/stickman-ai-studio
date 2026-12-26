import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  api,
  errorText,
  type Draft,
  type IdeaList,
  type Job,
  type Pitch,
  type Row,
  type Status,
  type View,
} from './api';
import { Home } from './Home';
import { Results } from './Results';
import { Setup } from './Setup';
import { Studio } from './Studio';
import { Style } from './Style';
import './app.css';

const JobBar: React.FC<{ job: Job; stop: () => void; hide: () => void }> = ({ job, stop, hide }) => {
  const last = job.log.at(-1),
    running = job.state === 'running',
    heading = { running: job.label, done: 'Done', failed: 'That did not work', stopped: 'Stopped' }[job.state];
  return (
    <div className={`job ${job.state}`} role="status">
      <b>{heading}</b>
      <span>{running ? last?.message : job.message !== heading && job.message}</span>
      {running && last?.percent !== undefined && (
        <span className="bar">
          <i style={{ width: `${last.percent * 100}%` }} />
        </span>
      )}
      <button onClick={running ? stop : hide}>{running ? 'Stop' : 'Dismiss'}</button>
    </div>
  );
};

const App: React.FC = () => {
  const [status, setStatus] = useState<Status | null>(null),
    [rows, setRows] = useState<Row[]>([]),
    [drafts, setDrafts] = useState<Draft[]>([]),
    [ideas, setIdeas] = useState<IdeaList | null>(null),
    [pitch, setPitch] = useState<Pitch | null>(null),
    [page, setPage] = useState(() => location.hash.slice(1)),
    [view, setView] = useState<View | null>(null),
    [job, setJob] = useState<Job | null>(null),
    [error, setError] = useState(''),
    [hidden, hide] = useState(0),
    [changed, setChanged] = useState<string[]>([]),
    [trashed, setTrashed] = useState<{ name: string; title: string } | null>(null);
  const project = ['setup', 'style', 'results'].includes(page) ? '' : page;

  const fail = useCallback((e: unknown) => setError(errorText(e)), []);
  const open = useCallback((to: string) => {
    location.hash = to;
  }, []);
  useEffect(() => {
    const follow = () => {
      setPage(location.hash.slice(1));
      setView(null);
      setChanged([]);
      setError('');
    };
    window.addEventListener('hashchange', follow);
    return () => window.removeEventListener('hashchange', follow);
  }, []);

  const reload = useCallback(() => {
    setError('');
    api<Row[]>('/api/projects').then(setRows).catch(fail);
    api<Draft[]>('/api/drafts').then(setDrafts).catch(fail);
    api<IdeaList | null>('/api/ideas').then(setIdeas).catch(fail);
    api<Pitch | null>('/api/pitch').then(setPitch).catch(fail);
    if (project)
      api<View>(`/api/projects/${project}`)
        .then(setView)
        .catch((e) => {
          open('');
          fail(e);
        });
  }, [project, open, fail]);
  useEffect(reload, [reload]);
  const loadStatus = useCallback(() => void api<Status>('/api/status').then(setStatus).catch(fail), [fail]);
  useEffect(loadStatus, [loadStatus]);

  // Progress arrives as it happens. When a job ends, show what it made.
  const latest = useRef({ project, reload, open, loadStatus });
  useEffect(() => {
    latest.current = { project, reload, open, loadStatus };
  });
  useEffect(() => {
    const events = new EventSource('/api/events');
    let before: string | undefined;
    events.onmessage = (m) => {
      const next: Job | null = JSON.parse(m.data);
      setJob(next);
      if (next && before === 'running' && next.state !== 'running') {
        const now = latest.current;
        if (next.state === 'done' && next.projectId && next.projectId !== now.project) now.open(next.projectId);
        else now.reload();
        now.loadStatus();
        setChanged(next.changed ?? []);
      }
      before = next?.state;
    };
    return () => events.close();
  }, []);

  if (!status) return <p className="page">{error || 'Opening the studio…'}</p>;
  const busy = job?.state === 'running',
    creating = busy && !job.projectId && !job.inline && !page,
    stop = () => void api('/api/stop', {}).catch(fail);
  const trash = (r: Row) =>
    void api<{ trashed: string }>(`/api/projects/${r.id}`, undefined, 'DELETE').then((x) => {
      setTrashed({ name: x.trashed, title: r.title });
      reload();
    }, fail);
  const untrash = () =>
    trashed &&
    void api('/api/untrash', { name: trashed.name }).then(() => {
      setTrashed(null);
      reload();
    }, fail);
  return (
    <>
      <header className="top">
        <a href="#">Stickman AI Studio</a>
        {project && (
          <select aria-label="Video" value={project} onChange={(e) => open(e.target.value)}>
            {rows.map((r) => (
              <option key={r.id} value={r.id}>
                {r.title}
              </option>
            ))}
          </select>
        )}
        <span className="sp" />
        <nav>
          <a href="#" aria-current={page === '' ? 'page' : undefined}>
            Videos
          </a>
          <a href="#style" aria-current={page === 'style' ? 'page' : undefined}>
            My style
          </a>
          <a href="#results" aria-current={page === 'results' ? 'page' : undefined}>
            Results
          </a>
          <a href="#setup" aria-current={page === 'setup' ? 'page' : undefined}>
            Setup
          </a>
        </nav>
      </header>
      {job && job.id !== hidden && !creating && <JobBar job={job} stop={stop} hide={() => hide(job.id)} />}
      {trashed && (
        <div className="job" role="status">
          <span>Deleted "{trashed.title}".</span>
          <button onClick={untrash}>Undo</button>
          <button onClick={() => setTrashed(null)}>Dismiss</button>
        </div>
      )}
      {error && (
        <div className="job failed" role="alert">
          <span>{error}</span>
          <button onClick={() => setError('')}>Dismiss</button>
        </div>
      )}
      {page === 'setup' ? (
        <Setup status={status} busy={busy} onStatus={setStatus} fail={fail} />
      ) : page === 'style' ? (
        <Style
          busy={busy}
          offline={status.brain === 'offline'}
          done={job?.state === 'done' ? job.id : 0}
          fail={fail}
          onSaved={loadStatus}
        />
      ) : page === 'results' ? (
        <Results fail={fail} />
      ) : project ? (
        view?.project.id === project ? (
          <Studio key={project} view={view} status={status} busy={busy} changed={changed} reload={reload} fail={fail} />
        ) : (
          <p className="page">Loading…</p>
        )
      ) : (
        <Home {...{ status, busy, fail, open, rows, drafts, ideas, pitch, job, stop, reload, trash }} />
      )}
    </>
  );
};
createRoot(document.getElementById('root')!).render(<App />);
