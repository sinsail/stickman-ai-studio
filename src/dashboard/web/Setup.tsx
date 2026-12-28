import React, { useState } from 'react';
import { api, errorText, type Status } from './api';
import { Accounts } from './Accounts';
import { MyVoice } from './MyVoice';

const KeyBox: React.FC<{
  title: string;
  hint: React.ReactNode;
  name: 'ANTHROPIC_API_KEY' | 'ELEVENLABS_API_KEY';
  test: 'writing' | 'voice';
  saved: boolean;
  canTest: boolean;
  busy: boolean;
  onStatus: (s: Status) => void;
}> = ({ title, hint, name, test, saved, canTest, busy, onStatus }) => {
  const [value, setValue] = useState(''),
    [note, setNote] = useState<{ ok: boolean; text: string } | null>(null),
    [waiting, setWaiting] = useState(false);
  const check = async () => {
    setWaiting(true);
    setNote({ ok: true, text: 'Testing the connection…' });
    try {
      const r = await api<{ message: string }>('/api/setup/test', { what: test });
      setNote({ ok: true, text: r.message });
    } catch (e) {
      setNote({ ok: false, text: errorText(e) });
    }
    setWaiting(false);
  };
  const save = async (key: string) => {
    try {
      onStatus(await api<Status>('/api/setup/keys', { [name]: key }));
      setValue('');
      if (key) await check();
      else setNote({ ok: true, text: 'Key removed.' });
    } catch (e) {
      setNote({ ok: false, text: errorText(e) });
    }
  };
  return (
    <section className="box">
      <h2>{title}</h2>
      <p className="note">{hint}</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save(value);
        }}
      >
        <label>
          API key {saved && <em>(one is saved)</em>}
          <input
            type="password"
            autoComplete="off"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder={saved ? 'Paste a new key to replace it' : 'Paste your key'}
          />
        </label>
        <div className="acts tight">
          <button disabled={!value.trim() || busy || waiting}>Save and test</button>
          {canTest && (
            <button type="button" disabled={waiting} onClick={check}>
              Test connection
            </button>
          )}
          {saved && (
            <button type="button" className="link" disabled={busy || waiting} onClick={() => save('')}>
              Remove key
            </button>
          )}
        </div>
      </form>
      {note && (
        <p role="status" className={note.ok ? 'good' : 'err'}>
          {note.text}
        </p>
      )}
    </section>
  );
};

export const Setup: React.FC<{
  status: Status;
  busy: boolean;
  onStatus: (s: Status) => void;
  fail: (e: unknown) => void;
}> = ({ status, busy, onStatus, fail }) => {
  const missing = status.checks.filter((c) => c.state === 'missing'),
    models = status.checks.some((c) => ['voice', 'timing', 'transcript'].includes(c.id) && c.state !== 'ok');
  return (
    <main className="page">
      <h1>Setup</h1>
      <p className="lead">
        {missing.length ? 'A few things are missing before you can make videos.' : 'Everything you need is ready.'}
      </p>
      <section className="box">
        <ul className="checks">
          {status.checks.map((c) => (
            <li key={c.id} className={c.state}>
              <b>{c.name}</b>
              <span>{c.detail}</span>
              <em>{c.state === 'ok' ? 'Ready' : c.state === 'missing' ? 'Missing' : 'Optional'}</em>
            </li>
          ))}
        </ul>
        <div className="acts tight">
          {models && (
            <button className="go" disabled={busy} onClick={() => api('/api/setup/models', {}).catch(fail)}>
              Install voices (about 600 MB)
            </button>
          )}
          <button onClick={() => api<Status>('/api/status').then(onStatus).catch(fail)}>Check again</button>
        </div>
      </section>
      <section className="box">
        <h2>Lifelike voices (free)</h2>
        <p className="note">
          Aiden and Ryan sound more like a person talking, and every other character gets a lifelike voice too. They are
          slow. The download is about 6 GB, and your computer needs 16 GB of memory to run them comfortably.
        </p>
        {status.lifelike.installed ? (
          <p className="good">Installed. New videos use Aiden. You can change that under Narrator.</p>
        ) : (
          <div className="acts tight">
            <button disabled={busy} onClick={() => api('/api/setup/lifelike', {}).catch(fail)}>
              Install the lifelike narrator
            </button>
          </div>
        )}
      </section>
      <section className="box">
        <h2>Nepali voices (free)</h2>
        <p className="note">
          For videos in Nepali: four narrators, voices for the other characters, and word timing. The download is about
          430 MB, and they run on your computer.
        </p>
        {status.nepali.installed ? (
          <p className="good">Installed. Choose Nepali under Language when you make a video.</p>
        ) : (
          <div className="acts tight">
            <button disabled={busy} onClick={() => api('/api/setup/nepali', {}).catch(fail)}>
              Install the Nepali voices
            </button>
          </div>
        )}
      </section>
      <MyVoice status={status} busy={busy} onStatus={onStatus} fail={fail} />
      <div className="pair">
        <KeyBox
          title="Claude writes the scripts"
          name="ANTHROPIC_API_KEY"
          test="writing"
          saved={status.keys.anthropic}
          canTest={status.brain !== 'offline'}
          busy={busy}
          onStatus={onStatus}
          hint={
            status.brain === 'claude-code'
              ? 'Connected through Claude Code, so you do not need a key.'
              : 'Install Claude Code and sign in, or paste a key from the Claude Console.'
          }
        />
        <KeyBox
          title="ElevenLabs voices (optional)"
          name="ELEVENLABS_API_KEY"
          test="voice"
          saved={status.keys.elevenlabs}
          canTest={status.keys.elevenlabs}
          busy={busy}
          onStatus={onStatus}
          hint="Free voices are included. ElevenLabs sounds more natural and uses credits from your ElevenLabs account."
        />
      </div>
      {status.keys.elevenlabs && (
        <label className="tick">
          <input
            type="checkbox"
            checked={status.cloudAudio}
            disabled={busy}
            onChange={(e) =>
              api<Status>('/api/setup/keys', { STUDIO_AUDIO: e.target.checked ? 'elevenlabs' : '' })
                .then(onStatus)
                .catch(fail)
            }
          />
          Also make music and sound effects with ElevenLabs (uses more credits)
        </label>
      )}
      <Accounts status={status} busy={busy} onStatus={onStatus} fail={fail} />
      <p className="note">Keys are saved in the .env file on this computer and are never shown again.</p>
    </main>
  );
};
