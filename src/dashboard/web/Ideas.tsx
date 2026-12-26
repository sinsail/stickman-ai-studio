import React, { useEffect, useState } from 'react';
import { AGES, COUNTRIES, type Age } from '../../storytelling/audience';
import { api, type IdeaList } from './api';
import { Pick } from './parts';

const TIMING = { now: 'Make it this week', rising: 'Growing', evergreen: 'Always searched' };
export const AGE_OPTIONS = Object.entries(AGES).map(([k, a]) => [k, a.label] as [string, string]);
const COUNTRY_OPTIONS = Object.entries(COUNTRIES) as [string, string][];
const ago = (at: string) => {
  const h = Math.round((Date.now() - Date.parse(at)) / 3.6e6);
  return h < 1 ? 'just now' : h < 24 ? `${h} h ago` : `${Math.round(h / 24)} days ago`;
};
/** What people are curious about right now, with links that show it. */
export const Ideas: React.FC<{
  list: IdeaList | null;
  /** The channel's own topics, used when the box is empty. */
  topics: string;
  age: Age;
  setAge: (a: string) => void;
  format: 'short' | 'long';
  disabled: boolean;
  fail: (e: unknown) => void;
  use: (topic: string) => void;
}> = ({ list, topics, age, setAge, format, disabled, fail, use }) => {
  const [niche, setNiche] = useState(list?.request.niche ?? ''),
    [country, setCountry] = useState<string>(list?.request.country ?? 'US'),
    [open, setOpen] = useState(false),
    found = list?.at;
  // Show fresh results; keep old ones folded away so the form stays short.
  useEffect(() => {
    if (found && Date.now() - Date.parse(found) < 10 * 60_000) setOpen(true);
  }, [found]);
  const find = () => api('/api/ideas', { niche, country, age, format }).catch(fail);
  return (
    <details className="finder" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Find a trending topic</summary>
      <div className="row">
        <label>
          Subject (empty: your channel's topics)
          <input
            value={niche}
            onChange={(e) => setNiche(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              e.preventDefault();
              if (!disabled) void find();
            }}
            placeholder={topics}
          />
        </label>
        <Pick label="Age group" value={age} options={AGE_OPTIONS} onChange={setAge} />
        <Pick label="Country" value={country} options={COUNTRY_OPTIONS} onChange={setCountry} />
      </div>
      <div className="acts tight">
        <button type="button" disabled={disabled} onClick={find}>
          {list ? 'Find new ideas' : 'Find ideas'}
        </button>
        <span className="note">Takes a few minutes.</span>
      </div>
      {list && (
        <>
          <p className="note">
            Found {ago(list.at)} for {AGES[list.request.age].label.toLowerCase()}, {COUNTRIES[list.request.country]}
            {list.request.niche && `, "${list.request.niche}"`}. These show what people are interested in. No one can
            promise that a video goes viral.
          </p>
          <ol className="topics">
            {list.ideas.map((i) => (
              <li key={i.topic}>
                <div>
                  <b>{i.topic}</b> <em className={i.timing}>{TIMING[i.timing]}</em>
                  <p>{i.angle}</p>
                  <p className="note">
                    {i.why}{' '}
                    {i.evidence.map((e, k) => (
                      <a key={k} href={e.url} target="_blank" rel="noreferrer">
                        {e.title || new URL(e.url).host}
                      </a>
                    ))}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    use([i.topic, i.angle && `Angle: ${i.angle}`].filter(Boolean).join('\n'));
                  }}
                >
                  Use this
                </button>
              </li>
            ))}
          </ol>
        </>
      )}
    </details>
  );
};
