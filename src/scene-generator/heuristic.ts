/** A plain director that needs no AI: it matches nouns in the narration to props. Used offline, and as a safety net. */
import { PROP_TYPES, type Emotion } from '../core/catalog';
import { SceneVisual, type Scene } from '../core/schema';
import { normWord, tokenize } from '../animation-engine/cues';
const WORDS: Record<string, string> = {
  money: 'money',
  dollars: 'money',
  cost: 'coin',
  price: 'coin',
  time: 'clock',
  year: 'calendar',
  years: 'calendar',
  idea: 'bulb',
  think: 'brain',
  mind: 'brain',
  data: 'datablock',
  information: 'datablock',
  internet: 'earth',
  world: 'earth',
  people: 'house',
  company: 'skyscraper',
  computer: 'computer',
  ai: 'robot',
  model: 'machine',
  words: 'token',
  word: 'token',
  question: 'question',
  answer: 'check',
  wrong: 'cross',
  problem: 'bomb',
  danger: 'skull',
  energy: 'bolt',
  power: 'battery',
  food: 'burger',
  health: 'heart',
  body: 'heart',
  science: 'flask',
  space: 'planet',
  light: 'sun',
  water: 'drop',
  hot: 'fire',
  cold: 'snowflake',
  secret: 'lock',
  fast: 'rocket',
  win: 'trophy',
  read: 'book',
  learn: 'book',
  search: 'magnifier',
  message: 'bubble',
  email: 'envelope',
  music: 'guitar',
};
const ACT: Record<Emotion, string> = {
  neutral: 'explain',
  excited: 'celebrate',
  curious: 'think',
  dramatic: 'shock',
  playful: 'laugh',
  serious: 'explain',
  warm: 'talk',
  whisper: 'sneak',
  urgent: 'panic',
  sarcastic: 'shrug',
};
const BG = ['street', 'plain', 'room', 'burst', 'park', 'mind', 'office', 'paper'] as const;
export function heuristicVisual(s: Pick<Scene, 'id' | 'lines' | 'purpose' | 'visual'>, i: number): SceneVisual {
  const toks = s.lines.flatMap((l) => tokenize(l.text)),
    found: { type: string; at: string }[] = [];
  for (const w of toks) {
    const n = normWord(w),
      type =
        n in PROP_TYPES && n !== 'custom'
          ? n
          : n.endsWith('s') && n.slice(0, -1) in PROP_TYPES
            ? n.slice(0, -1)
            : WORDS[n];
    if (type && !found.some((f) => f.type === type)) found.push({ type, at: n });
  }
  if (!found.length) found.push({ type: ['question', 'bulb', 'exclaim', 'gear'][i % 4], at: '30%' });
  const left = i % 2 === 0,
    cx = left ? 24 : 76,
    act = ACT[s.lines[0].emotion] ?? 'explain',
    use = found.slice(0, 3);
  return SceneVisual.parse({
    id: s.id,
    visual: s.visual,
    background: { type: s.purpose === 'interrupt' ? 'burst' : BG[i % BG.length] },
    characters: [
      {
        id: 'stix',
        cast: 'stix',
        x: cx,
        facing: left ? 'right' : 'left',
        enter: i % 3 === 1 ? (left ? 'walk-left' : 'walk-right') : 'none',
      },
    ],
    props: use.map((f, k) => ({
      id: `p${k}`,
      type: f.type,
      x: (left ? 50 : 14) + k * 18,
      size: k ? 'medium' : 'large',
      enter: f.at,
      enterStyle: ['pop', 'drop', 'rise'][(i + k) % 3],
      label: f.type === 'token' ? 'word' : undefined,
    })),
    timeline: [
      { at: 'start', target: 'stix', do: act === 'sneak' ? 'think' : act },
      { at: 'start', target: 'camera', do: 'zoom', to: 'stix', amount: 1.5 },
      { at: use[0].at, target: 'camera', do: 'reset' },
      { at: use[0].at, target: 'stix', do: 'point', to: 'p0' },
      ...use.slice(1).map((f, k) => ({ at: f.at, target: 'stix', do: ['surprised', 'explain'][k], to: `p${k + 1}` })),
      { at: '80%', target: 'p0', do: ['bounce', 'spin', 'grow'][i % 3], amount: 1.3 },
      { at: 'end', target: 'stix', do: ['nod', 'shrug', 'jump'][i % 3] },
    ],
    transition: ['wipe', 'cut', 'iris', 'cut', 'whip'][i % 5],
  });
}
