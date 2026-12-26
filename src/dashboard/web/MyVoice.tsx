import React, { useEffect, useRef, useState } from 'react';
import { api, errorText, type Status } from './api';

const PASSAGE =
  "Have you ever walked into a room and forgotten why you went there? You're not alone. It happens to almost everyone, and it isn't a sign that something is wrong. Your brain simply let go of one small thought, because it was busy looking after a bigger one. So go back to where you started. More often than not, the reason is waiting for you there.";
const LONGEST = 40;

/** Record or choose a sample of the creator's voice, and make a copy of it that can narrate videos. */
export const MyVoice: React.FC<{
  status: Status;
  busy: boolean;
  onStatus: (s: Status) => void;
  fail: (e: unknown) => void;
}> = ({ status, busy, onStatus, fail }) => {
  const [take, setTake] = useState<{ file: Blob; name: string; url: string } | null>(null),
    [recording, setRecording] = useState<MediaRecorder | null>(null),
    [seconds, setSeconds] = useState(0),
    [mine, setMine] = useState(false),
    [note, setNote] = useState(''),
    [again, setAgain] = useState(false),
    sample = useRef<HTMLAudioElement | null>(null);
  const { ready, installed } = status.myVoice;
  useEffect(() => () => sample.current?.pause(), []);
  useEffect(() => () => void (take && URL.revokeObjectURL(take.url)), [take]);
  useEffect(() => {
    if (!recording) return;
    const from = Date.now(),
      timer = setInterval(() => {
        const s = Math.floor((Date.now() - from) / 1000);
        setSeconds(s);
        if (s >= LONGEST && recording.state === 'recording') recording.stop();
      }, 250);
    return () => {
      clearInterval(timer);
      if (recording.state === 'recording') recording.stop();
      recording.stream.getTracks().forEach((t) => t.stop());
    };
  }, [recording]);
  const keep = (file: Blob, name: string) => setTake({ file, name, url: URL.createObjectURL(file) });
  const start = async () => {
    setNote('');
    try {
      // The browser's clean-up for calls makes a voice thin, and the copy would be thin too.
      const stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true },
        }),
        r = new MediaRecorder(stream),
        parts: Blob[] = [];
      r.ondataavailable = (e) => parts.push(e.data);
      r.onstop = () => {
        setRecording(null);
        keep(new Blob(parts, { type: r.mimeType }), 'my-voice.webm');
      };
      r.start();
      setTake(null);
      setSeconds(0);
      setRecording(r);
    } catch (e) {
      setNote(
        (e as Error).name === 'NotAllowedError'
          ? 'The browser is not allowed to use the microphone. Allow it next to the address bar, or choose a recording instead.'
          : 'No microphone was found. Record on your phone and choose that file instead.',
      );
    }
  };
  const make = async () => {
    if (!take) return;
    const form = new FormData();
    form.append('mine', mine ? 'yes' : '');
    form.append('file', take.file, take.name);
    try {
      await api('/api/my-voice', form);
      setTake(null);
      setAgain(false);
      setMine(false);
    } catch (e) {
      setNote(errorText(e));
    }
  };
  const listen = () => {
    sample.current?.pause();
    sample.current = new Audio(`/api/voices/my-voice/sample?${Date.now()}`);
    setNote('Loading…');
    sample.current
      .play()
      .then(() => setNote(''))
      .catch(() => setNote('That sample could not be played.'));
  };
  const remove = () => {
    if (!confirm('Delete the copy of your voice? Finished videos keep their sound.')) return;
    api<Status>('/api/my-voice', undefined, 'DELETE').then(onStatus).catch(fail);
  };
  return (
    <section className="box" id="my-voice">
      <h2>Your own voice (free)</h2>
      {ready && !again ? (
        <>
          <p className="note">Your voice is ready. Choose “My own voice” under Narrator when you make a video.</p>
          <div className="acts tight">
            <button onClick={listen}>Listen</button>
            <button disabled={busy} onClick={() => setAgain(true)}>
              Record it again
            </button>
            <button className="link" disabled={busy} onClick={remove}>
              Delete my voice
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="note">
            Read this aloud the way you want your videos to sound, in a quiet room. The computer learns your voice from
            it and can then read any script. English only. Your recording stays on this computer.
          </p>
          <blockquote className="passage">{PASSAGE}</blockquote>
          <div className="acts tight">
            {recording ? (
              <button className="go" onClick={() => recording.stop()}>
                Stop ({seconds} s)
              </button>
            ) : (
              <button className={take ? '' : 'go'} disabled={busy} onClick={start}>
                {take ? 'Record again' : 'Record'}
              </button>
            )}
            {ready && !recording && (
              <button className="link" onClick={() => (setTake(null), setAgain(false))}>
                Keep the voice I have
              </button>
            )}
          </div>
          {!recording && (
            <label>
              Or choose a recording (15 to 20 seconds of only you speaking)
              <input
                type="file"
                accept="audio/*,.m4a"
                disabled={busy}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) keep(f, f.name);
                  e.target.value = '';
                }}
              />
            </label>
          )}
          {take && (
            <>
              <audio controls src={take.url} aria-label="Your recording" />
              <label className="tick">
                <input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} />
                This is my own voice, or its owner said I may copy it
              </label>
              <div className="acts tight">
                <button className="go" disabled={busy || !mine} onClick={make}>
                  Make my voice{installed ? '' : ' (downloads about 730 MB, once)'}
                </button>
              </div>
            </>
          )}
        </>
      )}
      {note && (
        <p role="status" className="note">
          {note}
        </p>
      )}
    </section>
  );
};
