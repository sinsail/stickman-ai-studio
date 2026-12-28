import { isNepali, languageProblems } from '../core/language';
import { CAST, EMOTIONS, MOODS } from '../core/catalog';
import type { Report } from '../core/progress';
import {
  ScriptDraft,
  ScriptScene,
  ThumbnailDef,
  type ProjectInput,
  type Research,
  type Settings,
} from '../core/schema';
import { factSheet } from '../research';
import { readChannel } from '../storytelling/channel';
import { creatorGuide } from '../storytelling/guide';
import { pastVideos } from '../storytelling/results';
import {
  claimsToBeExpert,
  countWords,
  lintScript,
  openingProblems,
  planFor,
  rambling,
  TONE,
  type Plan,
} from '../storytelling/structure';
import { z } from 'zod';
import { askJson } from './llm';

const cast = Object.entries(CAST)
  .map(([k, c]) => `- ${k}: ${c.doc}`)
  .join('\n');
const SYSTEM = `You write narration for an animated stickman explainer channel on YouTube. Viewers are one thumb-flick from leaving, so every line earns the next one.

VOICE
- Plain spoken language for the age group in the brief: short sentences, concrete nouns, "you". One idea per sentence.
- Write for the ear, the way a person tells a friend something surprising: contractions, a mix of very short and longer sentences, a question or a plain reaction where one would really come ("That's the weird part."). Read each line aloud in your head; if nobody would say it like that, rewrite it. No "um" or other filler, because every word is also shown as a subtitle.
- Funny because it is specific and true, never because it is random. Understatement beats exclamation marks.
- Written for the ear. Contractions, fragments, rhythm. Spell numbers and symbols the way they are said ("ninety percent", not "90%").
- No greeting, no "in this video", no "let's dive in", no summary of what is coming.

GET TO THE POINT
- Viewers complain about AI videos that ramble. Every line adds a fact, a step, a turn or a laugh. If it can go without loss, it goes.
- Never tease without giving. The viewer gets a real partial answer in the first third, and each answer opens a better question. Only the main answer waits for the payoff, and it is never given away in the first 30 seconds (the first third of a Short).
- Running shorter than asked is fine. Padding is not.
- Never stall ("but first", "before we get into that"), never recap, never say one thing twice in different words.

STORY SHAPE (share of the running time; purposes in this order)
1. hook, first 30 seconds of a long video or 5 of a Short: one specific, surprising line that connects to the title. Then make it about the viewer. Then promise an answer without giving it.
2. setup, to about 25%: what most people believe, then the thing that breaks it.
3. story and explanation, to about 50%: the study or story, and the first partial answer. One visual idea at a time.
4. curiosity, at about 50%: a new question ("but that doesn't explain...").
5. explanation, to about 80%: the deeper reason, with a real-life example. After anything dense, go back to a person or a story.
6. payoff, to about 95%: the main answer the title promised, and one thing to try. The best line of the script lives here.
7. ending: one or two lines. Finish the story first: bring back something from the opening, changed by what we learned. If a next question follows, it grows out of that moment. A question about another topic sounds like an advert, and people leave. Name an earlier video only if it is in the list you are given and it answers that question. No goodbye.
Put an "interrupt" (a joke, a wrong turn, a character objecting) roughly every 30 seconds. Close one question only after opening the next.
A request to subscribe is optional: at most once, one sentence, right after a payoff.

OPENING LINE
The first line is spoken and shown as the first subtitle, in large letters. Many viewers read it with the sound off while deciding whether to stay.
- One complete sentence, 12 words at most, in everyday words. It makes sense without the picture and without the title.
- It is about something the viewer does, feels or believes, and it ends on the surprise. It is true and the video delivers it.
- Every one of the three hooks follows this. Write several, read them as plain text, and keep the ones you would stop for.
- In scene 1, give the first line "punch": the 1 to 3 words in a row that carry the surprise, copied exactly from the line. They are highlighted. No other line has it.

SCENE TO SCENE
- The viewer can leave at the end of any scene, so every scene ends on something that makes the next one needed: a "but", a consequence, a question, a choice, something about to go wrong. "And then" is not a reason to stay; "but" and "so" are.
- Every scene has one thing the viewer did not see coming: a fact, a turn, a cost, a laugh. If you cannot name it, merge the scene into its neighbour.
- Keep something at stake for a person: Stix wants something, tries, and it goes wrong. Facts land when they change what happens to someone.
- Plant a small detail early and let it come back changed near the end.

ONE THREAD
Pick one central analogy or running story and develop it from start to finish, instead of a new metaphor per scene. The narrator introduces it in words before using it ("think of your attention as a dog on a lead"): someone who only listens must never wonder where the dog came from.

CHARACTERS
The narrator speaks most lines (speaker "narrator"). Cast members may cut in with short lines of dialogue, at most 9 words, in their own voice:
${cast}
Use a cast line when it gets a laugh or asks what the viewer is thinking. Usually 2-5 per minute, always short.

TRUTH
- Use the research. Do not add statistics, studies, quotes or names that are not in it. "Linked to" is not "causes".
- Nobody in the video claims to be a doctor, therapist, scientist or other expert. No diagnosing, and no medical, financial or legal advice.
- Real people are credited in words. Never give them lines, and never draw them as a character.
- For each scene list its claims: "verified" (stated by a numbered fact from a source: give its number in "fact"), "general-knowledge", or "analogy" (a comparison that simplifies). If an analogy breaks down somewhere important, let a line admit it.

VISUALS
"visual" is one or two sentences telling the animator what happens on screen: who does what, what changes, what the joke is. Think action, not illustration. Something must move, break, transform or go wrong. Text on screen is seasoning.`;

const SCENE_SHAPE = `{"purpose": "hook|setup|curiosity|story|explanation|interrupt|payoff|ending", "lines": [{"speaker": "narrator or a cast id", "text": "", "emotion": "${EMOTIONS.join('|')}", "pause": 0, "punch": "first line of scene 1 only"}], "visual": "", "claims": [{"text": "", "kind": "verified|general-knowledge|analogy", "fact": "F1", "source": ""}]}`;
const formatNote = (s: Settings, d: number) =>
  s.format === 'short'
    ? `YouTube Short, ${d} seconds, vertical. Relentless pace: a new picture every 4-7 seconds.`
    : `YouTube video, ${d >= 60 ? `${d / 60} minutes` : `${d} seconds`}, widescreen. Give the big ideas room, but change the picture every 6-12 seconds.`;
const budget = (p: Plan) =>
  `Total narration: about ${p.words} words (${Math.round(p.words * 0.93)}-${Math.round(p.words * 1.07)}), across ${p.scenes[0]}-${p.scenes[1]} scenes of ${p.wordsPerScene[0]}-${p.wordsPerScene[1]} words. Re-hook the viewer at least every ${p.reHookEvery}. "pause" is extra silence after a line in seconds, for comic timing or weight; usually 0, up to 0.8.`;
const HEAD = `"title": "under 60 characters, curiosity without lying", "altTitles": ["", ""], "bigIdea": "the takeaway in one sentence", "hooks": [{"style": "e.g. shocking claim", "text": "12 words at most", "visual": ""}, 3 in total, each a different style], "chosenHook": 0, "musicMood": "${MOODS.join('|')}", "musicNotes": "", "description": "YouTube description, 2-3 sentences", "tags": [""]`;

export const sceneId = (index: number) => `s${String(index + 1).padStart(2, '0')}`;

export async function writeScript(
  input: ProjectInput,
  settings: Settings,
  r: Research,
  report: Report,
): Promise<ScriptDraft> {
  const system = [SYSTEM, creatorGuide()].filter(Boolean).join('\n\n'),
    plan = planFor(input.duration, settings.format, input.language),
    brief = `${TONE(input)}\nFormat: ${formatNote(settings, input.duration)}\n\n${factSheet(r)}\n\n${pastVideos()}`;
  if (plan.chapters === 1) {
    report({ stage: 'script', message: 'Writing hooks and narration' });
    return askJson(
      ScriptDraft,
      {
        system,
        effort: 'high',
        prompt: `${brief}\n\n${budget(plan)}\nWrite three hooks, choose the strongest, and open scene 1 with it.\nJSON shape: {${HEAD}, "scenes": [${SCENE_SHAPE}]}`,
      },
      (s) => [...languageProblems(s.scenes, input.language), ...lintScript(s, plan)],
    );
  }
  // Long videos: outline first, then one chapter at a time so the detail holds up to the end.
  report({ stage: 'script', message: `Outlining ${plan.chapters} chapters` });
  const Outline = ScriptDraft.omit({ scenes: true, chapters: true }).extend({
    thread: z.string(),
    chapters: z
      .array(
        z.object({ title: z.string(), goal: z.string(), beats: z.array(z.string()), openLoop: z.string().default('') }),
      )
      .min(2),
  });
  const o = await askJson(Outline, {
    system,
    effort: 'high',
    prompt: `${brief}\n\nPlan this video as ${plan.chapters} chapters. Each chapter ends by opening a question the next one answers. Follow the story shape: chapter 1 has the hook, the promise, and the belief that breaks. A first partial answer lands before the halfway point. Chapter ${Math.floor(plan.chapters / 2) + 1} opens with a new question. The last contains the main answer, one thing to try, and the ending.\nJSON shape: {${HEAD}, "thread": "the running story or analogy and how it develops", "chapters": [{"title": "", "goal": "", "beats": [""], "openLoop": ""}]}`,
  });
  const chapters: ScriptDraft['chapters'] = [],
    scenes: ScriptScene[] = [],
    per = Math.round(plan.words / o.chapters.length),
    Chapter = z.object({ scenes: z.array(ScriptScene).min(2) });
  for (const [i, c] of o.chapters.entries()) {
    report({
      stage: 'script',
      message: `Writing chapter ${i + 1}/${o.chapters.length}: ${c.title}`,
      percent: i / o.chapters.length,
    });
    const soFar = scenes
      .map((s) => s.lines.map((l) => (l.speaker === 'narrator' ? l.text : `[${l.speaker}] ${l.text}`)).join(' '))
      .join('\n');
    const last = i === o.chapters.length - 1,
      cp = { ...plan, words: per };
    const ch = await askJson(
      Chapter,
      {
        system,
        effort: 'medium',
        prompt: `${brief}\n\nOUTLINE\nThread: ${o.thread}\n${o.chapters.map((q, k) => `${k + 1}. ${q.title}: ${q.goal}\n${q.beats.map((b) => `   - ${b}`).join('\n')}\n   leaves open: ${q.openLoop}`).join('\n')}\n\n${soFar ? `NARRATION SO FAR (do not repeat its jokes or explanations)\n${soFar}\n\n` : `Open with this hook: ${o.hooks[o.chosenHook]?.text}\n\n`}Write chapter ${i + 1} only: "${c.title}". About ${per} words in scenes of ${plan.wordsPerScene[0]}-${plan.wordsPerScene[1]} words, with one "interrupt" scene. ${i === 0 ? 'Scene 1 has purpose "hook". Do not give the main answer away.' : 'Continue mid-flow, no recap.'} ${i === Math.floor(o.chapters.length / 2) ? 'Its first scene has purpose "curiosity" and asks a new question the answers so far do not settle.' : ''} ${last ? 'Include the "payoff", and finish with a scene of purpose "ending".' : 'Do not conclude the video.'}\nJSON shape: {"scenes": [${SCENE_SHAPE}]}`,
      },
      (v) => {
        const n = countWords({ scenes: v.scenes });
        return [
          ...languageProblems(v.scenes, input.language),
          ...(n < cp.words * 0.7 || n > cp.words * 1.22
            ? [`This chapter is ${n} words; it must be about ${cp.words}.`]
            : []),
          ...(i === 0 ? openingProblems(v.scenes) : []),
          ...rambling(v.scenes, scenes),
          ...claimsToBeExpert(v.scenes),
        ].slice(0, 8);
      },
    );
    chapters.push({ title: c.title, scene: sceneId(scenes.length) });
    scenes.push(...ch.scenes);
  }
  return ScriptDraft.parse({ ...o, chapters, scenes });
}

export async function writeThumbnails(
  title: string,
  bigIdea: string,
  hook: string,
  props: string,
): Promise<ThumbnailDef[]> {
  const T = z.object({ thumbnails: z.array(ThumbnailDef).min(3) });
  const r = await askJson(T, {
    system: `You design YouTube thumbnails for an animated stickman channel. A thumbnail is read in half a second at the size of a postage stamp: one main subject, one clear emotion, at most four words, one question in the viewer's head.\n\n${creatorGuide()}`,
    effort: 'low',
    prompt: `${isNepali(title) ? 'The headline, highlight and labels are in Nepali, in Devanagari script.\n' : ''}Video: ${title}\nBig idea: ${bigIdea}\nHook: ${hook}\n\nDesign 3 thumbnails with different layouts and different angles on the idea. The headline must not repeat the title: it adds a second piece of the puzzle, and is true to the video.\nLayouts: big-face (huge reaction, one prop), point (character points at a prop), versus (two props compared, character torn between them), tiny-vs-huge (small character facing a giant prop).\nBackground: yellow, orange, blue, green, red, purple, pink, teal. Expressions: shocked, surprised, scared, angry, smug, confused, laughing, dizzy, skeptical, excited. Poses: shock, surprised, shrug, panic, facepalm, think, scared, celebrate, laugh.\nCast: ${Object.keys(CAST).join(', ')}. Props: ${props}\nJSON shape: {"thumbnails": [{"layout": "", "headline": "2-4 words", "highlight": "the one word to shout", "background": "", "cast": "${readChannel().host}", "expression": "", "pose": "", "prop": "", "propLabel": "only for props with a label, max 8 characters", "prop2": "versus only", "prop2Label": "", "idea": "why someone clicks"}]}`,
  });
  return r.thumbnails.slice(0, 3);
}
