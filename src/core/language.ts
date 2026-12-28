/** The languages a video can be made in. Used by the pages as well, so nothing here touches files. */
export const LANGUAGES = { en: 'English', ne: 'Nepali (नेपाली)' } as const;
export type Language = keyof typeof LANGUAGES;
export const LANGUAGE_IDS = Object.keys(LANGUAGES) as [Language, ...Language[]];

/** Written in Devanagari, the Nepali script. */
export const isNepali = (text: string) => /[\u0904-\u0939]/.test(text);
/** A word that ends a sentence. "।" is the Nepali full stop. */
export const SENTENCE_END = /[.!?।]["')]*$/;
export const sentences = (text: string) => text.split(/(?<=[.!?।])\s+/);

/** Added to every request that writes words for the video. */
export const languageNote = (l: Language | undefined) =>
  l === 'ne'
    ? `
VIDEO LANGUAGE: NEPALI. Everything a viewer hears or reads is in Nepali, written in Devanagari: every "text" of a line, "punch", hooks, titles, headlines, on-screen words, labels, description, Shorts.
- Think in Nepali; never translate an English sentence word for word. Write the way a friendly, educated person in Kathmandu talks: everyday words, short sentences, polite "तपाईं". No stiff Sanskrit words where people say something simpler, and correct spelling and verb endings.
- Common loanwords are fine, in Devanagari: फोन, भिडियो, इन्टरनेट. Names of people, places and brands are in Devanagari too.
- Lines that are spoken have no Latin letters and no digits. Write numbers as Nepali words: "पाँच सय", "नब्बे प्रतिशत". End sentences with "।", "?" or "!".
- Where these rules quote English phrases or jokes as examples, follow the idea, not the words. Examples from daily life in Nepal are welcome when they are true.
- JSON keys, ids and every fixed choice stay in English. So do notes that only the maker reads: visual, idea, why, note, angle, claims, quotes from sources.`
    : '';
/** Words the Nepali voice would read wrongly or skip. */
export function languageProblems(scenes: { lines: { text: string }[] }[], l: Language | undefined): string[] {
  if (l !== 'ne') return [];
  return scenes
    .flatMap((s, i) =>
      s.lines.flatMap(({ text }) => {
        const foreign = text.match(/[A-Za-z0-9]+/);
        if (!isNepali(text)) return [`Scene ${i + 1}: "${text}" is not in Nepali.`];
        return foreign
          ? [`Scene ${i + 1}: write "${foreign[0]}" in Devanagari, the way it is said, and numbers as words.`]
          : [];
      }),
    )
    .slice(0, 6);
}
