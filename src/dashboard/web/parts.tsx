import type { Language } from '../../core/language';
import React, { useEffect, useRef, useState } from 'react';
import { api, errorText, type Status, type Voice } from './api';

export const LOOKS: [string, string][] = [
  ['classic', 'Classic white'],
  ['notebook', 'Notebook paper'],
  ['pastel', 'Soft pastel'],
  ['bold', 'Bold yellow'],
];
export const Choice: React.FC<{
  label: string;
  value: string;
  options: [string, string][];
  onChange: (v: string) => void;
}> = ({ label, value, options, onChange }) => (
  <div>
    <span className="lab">{label}</span>
    <div className="seg" role="group" aria-label={label}>
      {options.map(([k, name]) => (
        <button type="button" key={k} aria-pressed={k === value} onClick={() => onChange(k)}>
          {name}
        </button>
      ))}
    </div>
  </div>
);
export const Pick: React.FC<{
  label: string;
  value: string;
  options: [string, string][];
  disabled?: boolean;
  onChange: (v: string) => void;
}> = ({ label, value, options, disabled, onChange }) => (
  <label>
    {label}
    <select value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
      {options.map(([k, name]) => (
        <option key={k} value={k}>
          {name}
        </option>
      ))}
    </select>
  </label>
);
/** Saves when the handle is let go, not on every step. */
export const Slider: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  disabled: boolean;
  onSave: (n: number) => void;
}> = ({ label, value, min, max, step, disabled, onSave }) => {
  const [now, setNow] = useState(value);
  useEffect(() => setNow(value), [value]);
  const save = () => now !== value && onSave(now);
  return (
    <label>
      <span className="between">
        {label}
        <span>{Math.round(now * 100)}%</span>
      </span>
      <input
        type="range"
        aria-label={label}
        aria-valuetext={`${Math.round(now * 100)}%`}
        min={min}
        max={max}
        step={step}
        value={now}
        disabled={disabled}
        onChange={(e) => setNow(Number(e.target.value))}
        onPointerUp={save}
        onKeyUp={save}
      />
    </label>
  );
};
export const CopyButton: React.FC<{ text: string; children: React.ReactNode }> = ({ text, children }) => {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={() =>
        navigator.clipboard.writeText(text).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        })
      }
    >
      {done ? 'Copied' : children}
    </button>
  );
};
/** Choose a narrator and hear it first. */
export const VoicePicker: React.FC<{
  status: Status;
  value: string;
  language?: Language;
  disabled?: boolean;
  onChange: (v: string) => void;
}> = ({ status, value, language = 'en', disabled, onChange }) => {
  const [cloud, setCloud] = useState<Voice[]>([]),
    [note, setNote] = useState(''),
    audio = useRef<HTMLAudioElement | null>(null);
  useEffect(() => {
    if (status.elevenlabs)
      api<Voice[]>('/api/voices')
        .then(setCloud)
        .catch((e) => setNote(errorText(e)));
  }, [status.elevenlabs]);
  useEffect(() => () => audio.current?.pause(), []);
  const nepali = language === 'ne',
    title = (v: string) => v[0].toUpperCase() + v.slice(1),
    options: [string, string][] = nepali
      ? status.nepali.voices.map((v) => [v, title(v)])
      : status.elevenlabs
        ? cloud.map((v) => [v.id, v.name])
        : status.kokoro
          ? status.voices.map((v) => [v, title(v)])
          : [],
    sample =
      (nepali && value) || value === 'my-voice' || status.lifelike.voices.includes(value)
        ? `/api/voices/${value}/sample`
        : status.elevenlabs
          ? cloud.find((v) => v.id === value)?.preview
          : value && `/api/voices/${value}/sample`;
  if (!nepali && status.lifelike.installed)
    options.unshift(...status.lifelike.voices.map((v): [string, string] => [v, `${title(v)} (lifelike, slow)`]));
  if (!nepali && status.myVoice.ready) options.unshift(['my-voice', 'My own voice']);
  if (value && !nepali && !options.some(([k]) => k === value)) options.push([value, value]);
  const play = () => {
    audio.current?.pause();
    audio.current = new Audio(sample || undefined);
    setNote('Loading…');
    audio.current
      .play()
      .then(() => setNote(''))
      .catch(() => setNote('That sample could not be played.'));
  };
  return (
    <div>
      <div className="voice">
        <Pick
          label="Narrator"
          value={value}
          disabled={disabled}
          options={[['', 'Studio default'], ...options]}
          onChange={onChange}
        />
        <button type="button" disabled={!sample} onClick={play}>
          Listen
        </button>
      </div>
      {note && <p className="note">{note}</p>}
    </div>
  );
};
