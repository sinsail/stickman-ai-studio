/** Who the video is for. The age group changes words, examples, jokes and pace, not the facts. */
import { languageNote } from '../core/language';
import type { ProjectInput } from '../core/schema';

interface AgeGroup {
  label: string;
  guide: string;
  /** May the creator's own strong language be used at all? */
  adult?: boolean;
}
export const AGES = {
  everyone: {
    label: 'Everyone',
    guide:
      'A mixed audience. Examples from daily life that a teenager and a grandparent both know. Assume no background knowledge.',
  },
  kids: {
    label: 'Kids (6-12)',
    guide:
      'Children aged 6 to 12. Very short sentences and everyday words; explain any new word at once by showing it. Physical comedy and silly but true comparisons: school, pets, snacks, games. Nothing frightening, violent, romantic or cynical. No dares and nothing dangerous to copy. Never ask them to buy, subscribe, comment or share personal details.',
  },
  teens: {
    label: 'Teens (13-17)',
    guide:
      'Teenagers aged 13 to 17. Quick and dry, never preachy, never talking down. Situations they live in: school, friends, phones, games, first jobs. Do not imitate slang; it ages in a week. Nothing sexual, no drugs, no body shaming, no dangerous challenges.',
  },
  'young-adults': {
    label: 'Young adults (18-24)',
    guide:
      'Adults aged 18 to 24. Fast, self-aware, a little absurd. Situations: studying, first pay, rent, dating, being online too much. They have heard the basics, so go straight to the part nobody told them.',
    adult: true,
  },
  adults: {
    label: 'Adults (25-44)',
    guide:
      'Adults aged 25 to 44, short of time. Say early why this matters to their money, work, health, home or family. Situations: work, bills, relationships, small children, tiredness. Dry humour about ordinary life.',
    adult: true,
  },
  older: {
    label: 'Adults 45+',
    guide:
      'Adults aged 45 and over. Clear and unhurried, but never slow or patronising. Assume life experience and build on it. Explain new technology words, not life. References that go back further than the last five years.',
    adult: true,
  },
} as const satisfies Record<string, AgeGroup>;
export type Age = keyof typeof AGES;
export const AGE_IDS = Object.keys(AGES) as [Age, ...Age[]];
const group = (a: Age): AgeGroup => AGES[a];

export const audienceNote = (i: Pick<ProjectInput, 'age' | 'audience'> & Partial<Pick<ProjectInput, 'language'>>) =>
  `Age group: ${group(i.age).label}. ${group(i.age).guide}\nMore about them: ${i.audience}\nWording: ${
    group(i.age).adult
      ? 'keep it clean unless the creator’s own voice below uses strong language. Even then use it rarely, and never in the hook, the title or on screen.'
      : 'clean, with no swearing at all, whatever the creator’s own voice below does.'
  }${languageNote(i.language)}`;

/** Where to look for trends. */
export const COUNTRIES = {
  US: 'United States',
  GB: 'United Kingdom',
  CA: 'Canada',
  AU: 'Australia',
  IN: 'India',
  NP: 'Nepal',
  PK: 'Pakistan',
  BD: 'Bangladesh',
  PH: 'Philippines',
  NG: 'Nigeria',
  ZA: 'South Africa',
  DE: 'Germany',
  FR: 'France',
  ES: 'Spain',
  BR: 'Brazil',
  MX: 'Mexico',
  JP: 'Japan',
} as const;
export type Country = keyof typeof COUNTRIES;
