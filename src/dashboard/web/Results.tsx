import React, { useEffect, useState } from 'react';
import { APPROACHES } from '../../storytelling/formats';
import { api, type ResultRow, type Results as Data } from './api';

const NUMBERS: ['ctr' | 'at30' | 'viewed', string][] = [
  ['ctr', 'Click-through rate %'],
  ['at30', 'Still watching at 30 s %'],
  ['viewed', 'Average viewed %'],
];
const Row: React.FC<{ row: ResultRow; save: (id: string, change: object) => void }> = ({ row, save }) => (
  <tr>
    <td>
      <a href={`#${row.id}`}>{row.title}</a>
      <small>
        {row.approach ? APPROACHES[row.approach] : 'No format'} · {row.format === 'short' ? 'Short' : 'Widescreen'},{' '}
        {row.seconds < 120 ? `${row.seconds} s` : `${Math.round(row.seconds / 60)} min`}
      </small>
      {row.reading && <p>{row.reading}</p>}
    </td>
    {NUMBERS.map(([k, label]) => (
      <td key={k}>
        <input
          type="number"
          min={0}
          max={k === 'viewed' ? 500 : 100}
          step="0.1"
          aria-label={`${label}, ${row.title}`}
          defaultValue={row[k] ?? ''}
          onBlur={(e) => {
            const v = e.target.value === '' ? null : Number(e.target.value);
            if (v !== row[k]) save(row.id, { [k]: v });
          }}
        />
      </td>
    ))}
    <td>
      <input
        aria-label={`Lesson, ${row.title}`}
        maxLength={300}
        defaultValue={row.lesson}
        onBlur={(e) => e.target.value !== row.lesson && save(row.id, { lesson: e.target.value })}
      />
    </td>
  </tr>
);
export const Results: React.FC<{ fail: (e: unknown) => void }> = ({ fail }) => {
  const [data, setData] = useState<Data | null>(null);
  useEffect(() => {
    api<Data>('/api/results').then(setData).catch(fail);
  }, [fail]);
  const save = (id: string, change: object) => api<Data>(`/api/results/${id}`, change, 'PUT').then(setData, fail);
  if (!data) return <p className="page">Loading…</p>;
  return (
    <main className="page results">
      <h1>Results</h1>
      <p className="lead">
        Copy the numbers from YouTube Studio. They are saved on this computer, and Claude reads them when it writes your
        next pitch.
      </p>
      <section className="box">
        <h2>First test: {data.test.made} of 6 videos</h2>
        <p className="note">Same length and same character, so the formats can be compared.</p>
        <ul className="test">
          {data.test.parts.map((p) => (
            <li key={p.approach}>
              <b>{APPROACHES[p.approach]}</b> {p.made} of {p.of}
            </li>
          ))}
        </ul>
      </section>
      {data.rows.length ? (
        <div className="wide">
          <table>
            <thead>
              <tr>
                <th>Video</th>
                {NUMBERS.map(([k, label]) => (
                  <th key={k}>{label}</th>
                ))}
                <th>Lesson</th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((r) => (
                <Row key={r.id} row={r} save={save} />
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p>Your videos appear here once you have made one.</p>
      )}
      <p className="note">
        A spike in YouTube's graph means people watched a moment again or shared it. It was very good or confusing, so
        check which. One or two videos never prove that a format wins.
      </p>
    </main>
  );
};
