/** Videos in Nepali: the words, their timing, the subtitles, the rules for scripts, and the voices when they are installed. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { estimateWords, normWord, resolveCue, tokenize } from '../src/animation-engine/cues';
import { languageProblems } from '../src/core/language';
import { ProjectInput, Settings } from '../src/core/schema';
import { audienceNote } from '../src/storytelling/audience';
import { openingProblems, planFor } from '../src/storytelling/structure';
import { chunkWords } from '../src/subtitles/chunks';
import { needVoice, passages, takeHash } from '../src/voiceover';
import { alignLetters, missingWords, scriptWords } from '../src/voiceover/align';
import { hasNepali, hearNepali, nepali } from '../src/voiceover/local';

const LINE = 'तपाईंको फोन जाडोमा किन मर्छ? ब्याट्री भित्रको रसायन ढिलो हुन्छ।';
const words = (text: string) => estimateWords([{ text }]).words;

test('Nepali words are kept whole, without the full stop', () => {
  assert.equal(tokenize(LINE).length, 10);
  assert.equal(normWord('हुन्छ।'), 'हुन्छ');
  assert.equal(normWord("Don't!"), 'dont');
});
test('animation can be pinned to Nepali words', () => {
  const w = words(LINE);
  assert.equal(resolveCue('ब्याट्री भित्रको', w, 9), w[5].s);
  assert.equal(resolveCue('किन मर्छ +0.3', w, 9), w[3].s + 0.3);
  assert.equal(resolveCue('चन्द्रमा', w, 9), null);
});
test('a subtitle ends where a Nepali sentence ends', () => {
  const cards = chunkWords(words('यो सानो छ। त्यो ठूलो छ।'), 'long').map((c) => c.words.map((w) => w.w).join(' '));
  assert.deepEqual(cards, ['यो सानो छ।', 'त्यो ठूलो छ।']);
});
test('a word is found when the recogniser writes the same sound with another letter', () => {
  assert.deepEqual(missingWords('तपाईंको दिमागले हजारौँ कुरा बिर्सन्छ।', 'तपाइनको दिमागले हजारो कुरा बिर्षन्छ'), []);
  assert.equal(missingWords('तपाईंको दिमाग चन्द्रमा हो।', 'तपाइनको दिमाग हो').length, 1);
});
test('words get their time even when the recogniser joins or splits them', () => {
  const script = scriptWords([{ text: 'फोन बन्द भयो।' }]),
    { words, confidence } = alignLetters(
      script,
      [
        { w: 'फोनबन्', s: 0.2, e: 0.9 },
        { w: 'द', s: 0.9, e: 1 },
        { w: 'भयो', s: 1.2, e: 1.6 },
      ],
      0,
      2,
    );
  assert.equal(confidence, 1);
  assert.deepEqual(
    words.map((w) => w.w),
    ['फोन', 'बन्द', 'भयो।'],
  );
  assert.ok(Math.abs(words[1].s - 0.55) < 0.02 && Math.abs(words[2].s - 1.2) < 0.01);
});
test('a Nepali script is asked for, and Latin letters and digits are sent back', () => {
  const ne = ProjectInput.parse({ topic: 'x', language: 'ne' }),
    en = ProjectInput.parse({ topic: 'x' });
  assert.match(audienceNote(ne), /Devanagari/);
  assert.doesNotMatch(audienceNote(en), /Nepali/);
  const scene = (text: string) => [{ lines: [{ text }] }];
  assert.deepEqual(languageProblems(scene(LINE), 'ne'), []);
  assert.match(languageProblems(scene('यो AI हो।'), 'ne')[0], /"AI" in Devanagari/);
  assert.match(languageProblems(scene('५०० होइन, 500 मान्छे।'), 'ne')[0], /"500"/);
  assert.match(languageProblems(scene('Hello there.'), 'ne')[0], /not in Nepali/);
  assert.deepEqual(languageProblems(scene('Hello there.'), 'en'), []);
  assert.ok(planFor(60, 'short', 'ne').words < planFor(60, 'short').words);
});
test('the highlighted words of a Nepali opening are recognised', () => {
  const open = (punch: string) =>
    openingProblems([{ lines: [{ speaker: 'narrator', text: LINE, emotion: 'neutral', pause: 0, punch }] }]);
  assert.deepEqual(open('किन मर्छ'), []);
  assert.equal(open('चन्द्रमा').length, 1);
});
test('an English voice never reads Nepali, and a Nepali voice never reads English', () => {
  const p = (language: 'en' | 'ne', narrator: string) =>
      ({ input: { language }, settings: Settings.parse({ voice: { narrator } }) }) as never,
    scene = {
      characters: [],
      lines: [0, 1].map(() => ({ speaker: 'narrator', text: 'x', emotion: 'neutral', pause: 0 })),
    } as never,
    key = (language: 'en' | 'ne', narrator: string) =>
      takeHash(p(language, narrator), scene, language === 'ne' ? 'nepali' : 'kokoro');
  assert.equal(key('ne', 'Aiden'), key('ne', 'sita'));
  assert.notEqual(key('ne', 'bikram'), key('ne', 'sita'));
  assert.equal(key('en', 'sita'), key('en', ''));
  assert.equal(passages(p('ne', 'Aiden'), scene).length, 2, 'the lifelike way of reading is for English');
  assert.throws(
    () => needVoice(ProjectInput.parse({ language: 'ne' }), Settings.parse({ voice: { provider: 'elevenlabs' } })),
    /free Nepali voices only/,
  );
});
test('the Nepali voices speak, and every word gets its time', { skip: !hasNepali() && 'not installed' }, async () => {
  for (const [model, sid] of [
    ['nepali', 15],
    ['nepaliMan', 0],
  ] as const) {
    const { pcm, rate } = await nepali(LINE, model, sid, 1),
      seconds = pcm.length / rate,
      { words, confidence } = alignLetters(scriptWords([{ text: LINE }]), await hearNepali(pcm, rate), 0, seconds);
    assert.ok(seconds > 2.5 && seconds < 9, `${seconds} s`);
    assert.ok(confidence >= 0.8, `${model} was understood for ${confidence}`);
    assert.ok(words.every((w, i) => w.e > w.s && (!i || w.s >= words[i - 1].s)));
  }
});
