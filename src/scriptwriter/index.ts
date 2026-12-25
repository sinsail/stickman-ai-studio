import { CAST, EMOTIONS, MOODS } from '../core/catalog';
import type { Report } from '../core/progress';
import { ScriptDraft, ScriptScene, ThumbnailDef, type ProjectInput, type Research, type Settings } from '../core/schema';
import { countWords, lintScript, planFor, TONE, type Plan } from '../storytelling/structure';
import { z } from 'zod';
import { askJson } from './llm';

const cast = Object.entries(CAST).map(([k, c]) => `- ${k}: ${c.doc}`).join('\n');
const SYSTEM = `You write narration for an animated stickman explainer channel on YouTube. Viewers are one thumb-flick from leaving, so every line earns the next one.

VOICE
- Explain it the way you would to a sharp 12-year-old: short sentences, concrete nouns, "you". One idea per sentence.
- Funny because it is specific and true, never because it is random. Understatement beats exclamation marks.
- Written for the ear. Contractions, fragments, rhythm. Spell numbers and symbols the way they are said ("ninety percent", not "90%").
- No greeting, no "in this video", no "let's dive in", no summary of what is coming.

STORY SHAPE
1. hook: the first sentence opens a gap the viewer needs closed. A startling true claim, an uncomfortable "what if", or a scene already in trouble. At most 16 words.
2. setup: the problem or mystery, made personal.
3. curiosity: why it matters to this viewer, plus a promise that is only paid off later.
4. story: a concrete character in a concrete situation that carries the concept.
5. explanation: one visual idea at a time. Each step answers "but wait, then how...?" from the step before.
6. interrupt: a joke, a wrong turn, a character objecting. Roughly every 30 seconds.
7. payoff: the insight the hook promised. The best line of the script lives here.
8. ending: one line worth repeating to a friend, ideally echoing the hook. No "like and subscribe".
Purposes may repeat and mix after the opening. Close one curiosity loop only after opening the next.

ONE THREAD
Pick one central analogy or running story and develop it from start to finish, instead of a new metaphor per scene.

CHARACTERS
The narrator speaks most lines (speaker "narrator"). Cast members may cut in with short lines of dialogue, at most 9 words, in their own voice:
${cast}
Use a cast line when it gets a laugh or asks what the viewer is thinking. Usually 2-5 per minute, always short.

TRUTH
- Every number, date, name, quotation, record ("first", "biggest") and cause must come from the numbered facts. If the facts do not say it, the script does not say it. When you want a detail you do not have, write the line without it.
- Say it no more strongly than the fact does. "Can" does not become "will", "some" does not become "most", "linked to" does not become "causes".
- Lean on facts marked "confirmed". Use "general knowledge" facts only for things that are widely known.
- Jokes and story events may be invented, but must not sound like facts about the real world.
- For each scene list its claims, with the numbers of the facts each one rests on, such as ["F3"]: "verified" (stated by a sourced fact), "general-knowledge", or "analogy" (a comparison that simplifies). If an analogy breaks down somewhere important, let a line admit it.

VISUALS
"visual" is one or two sentences telling the animator what happens on screen: who does what, what changes, what the joke is. Think action, not illustration. Something must move, break, transform or go wrong. Text on screen is seasoning.`;

const SCENE_SHAPE = `{"purpose": "hook|setup|curiosity|story|explanation|interrupt|payoff|ending", "lines": [{"speaker": "narrator or a cast id", "text": "", "emotion": "${EMOTIONS.join('|')}", "pause": 0}], "visual": "", "claims": [{"text": "", "kind": "verified|general-knowledge|analogy", "facts": ["F1"]}]}`;
const factSheet = (r: Research) => `RESEARCH\nCore question: ${r.coreQuestion}\n${r.summary}\nFacts:\n${r.facts.map((f, i) => `F${i + 1} [${f.confirmed ? 'confirmed, ' : ''}${f.confidence === 'general-knowledge' ? 'general knowledge' : f.confidence}${f.source ? `: ${f.source}` : ''}] ${f.text}`).join('\n')}\nMisconceptions:\n${r.misconceptions.map((x) => `- ${x}`).join('\n')}\nPossible analogies:\n${r.analogies.map((x) => `- ${x}`).join('\n')}\nSurprising:\n${r.surprising.map((x) => `- ${x}`).join('\n')}`;
const formatNote = (s: Settings, d: number) => (s.format === 'short' ? `YouTube Short, ${d} seconds, vertical. Relentless pace: a new picture every 4-7 seconds.` : `YouTube video, ${d >= 60 ? `${d / 60} minutes` : `${d} seconds`}, widescreen. Give the big ideas room, but change the picture every 6-12 seconds.`);
const budget = (p: Plan) => `Total narration: about ${p.words} words (${Math.round(p.words * 0.93)}-${Math.round(p.words * 1.07)}), across ${p.scenes[0]}-${p.scenes[1]} scenes of ${p.wordsPerScene[0]}-${p.wordsPerScene[1]} words. Re-hook the viewer at least every ${p.reHookEvery}. "pause" is extra silence after a line in seconds, for comic timing or weight; usually 0, up to 0.8.`;
const HEAD = `"title": "under 60 characters, curiosity without lying", "altTitles": ["", ""], "bigIdea": "the takeaway in one sentence", "hooks": [{"style": "e.g. shocking claim", "text": "", "visual": ""}, 3 in total, each a different style], "chosenHook": 0, "musicMood": "${MOODS.join('|')}", "musicNotes": "", "description": "YouTube description, 2-3 sentences", "tags": [""]`;

/** "Verified" is earned by pointing at a sourced fact. The source is copied from that fact, never taken from the writer's word. */
export const ground = (scenes: ScriptScene[], r: Research): ScriptScene[] => scenes.map((s) => ({ ...s, claims: s.claims.map((c) => {
  if (c.kind === 'analogy') return { ...c, source: undefined };
  const f = c.facts.map((k) => r.facts[Number(k.replace(/\D/g, '')) - 1]).find((x) => x?.source && x.confidence !== 'general-knowledge');
  return { ...c, kind: f ? 'verified' as const : 'general-knowledge' as const, source: f?.source };
}) }));

export async function writeScript(input: ProjectInput, settings: Settings, r: Research, report: Report): Promise<ScriptDraft> {
  const plan = planFor(input.duration, settings.format), brief = `${TONE(input)}\nFormat: ${formatNote(settings, input.duration)}\n\n${factSheet(r)}`;
  if (plan.chapters === 1) {
    report({ stage: 'script', message: 'Writing hooks and narration' });
    return askJson(ScriptDraft, { system: SYSTEM, effort: 'high', prompt: `${brief}\n\n${budget(plan)}\nWrite three hooks, choose the strongest, and open scene 1 with it.\nJSON shape: {${HEAD}, "scenes": [${SCENE_SHAPE}]}` }, (s) => lintScript(s, plan)).then((s) => ({ ...s, scenes: ground(s.scenes, r) }));
  }
  // Long videos: outline first, then one chapter at a time so the detail holds up to the end.
  report({ stage: 'script', message: `Outlining ${plan.chapters} chapters` });
  const Outline = ScriptDraft.omit({ scenes: true }).extend({ thread: z.string(), chapters: z.array(z.object({ title: z.string(), goal: z.string(), beats: z.array(z.string()), openLoop: z.string().default('') })).min(2) });
  const o = await askJson(Outline, { system: SYSTEM, effort: 'high', prompt: `${brief}\n\nPlan this video as ${plan.chapters} chapters. Each chapter ends by opening a question the next one answers. Chapter 1 contains hook, setup and curiosity; the last contains the payoff and ending.\nJSON shape: {${HEAD}, "thread": "the running story or analogy and how it develops", "chapters": [{"title": "", "goal": "", "beats": [""], "openLoop": ""}]}` });
  const scenes: ScriptScene[] = [], per = Math.round(plan.words / o.chapters.length), Chapter = z.object({ scenes: z.array(ScriptScene).min(2) });
  for (const [i, c] of o.chapters.entries()) {
    report({ stage: 'script', message: `Writing chapter ${i + 1}/${o.chapters.length}: ${c.title}`, percent: i / o.chapters.length });
    const soFar = scenes.map((s) => s.lines.map((l) => (l.speaker === 'narrator' ? l.text : `[${l.speaker}] ${l.text}`)).join(' ')).join('\n');
    const last = i === o.chapters.length - 1, cp = { ...plan, words: per };
    const ch = await askJson(Chapter, {
      system: SYSTEM, effort: 'medium',
      prompt: `${brief}\n\nOUTLINE\nThread: ${o.thread}\n${o.chapters.map((q, k) => `${k + 1}. ${q.title}: ${q.goal}\n${q.beats.map((b) => `   - ${b}`).join('\n')}\n   leaves open: ${q.openLoop}`).join('\n')}\n\n${soFar ? `NARRATION SO FAR (do not repeat its jokes or explanations)\n${soFar}\n\n` : `Open with this hook: ${o.hooks[o.chosenHook]?.text}\n\n`}Write chapter ${i + 1} only: "${c.title}". About ${per} words in scenes of ${plan.wordsPerScene[0]}-${plan.wordsPerScene[1]} words, with one "interrupt" scene. ${i === 0 ? 'Scene 1 has purpose "hook".' : 'Continue mid-flow, no recap.'} ${last ? 'Include the "payoff", and finish with a scene of purpose "ending".' : 'Do not conclude the video.'}\nJSON shape: {"scenes": [${SCENE_SHAPE}]}`,
    }, (v) => { const n = countWords({ scenes: v.scenes }); return n < cp.words * 0.8 || n > cp.words * 1.22 ? [`This chapter is ${n} words; it must be about ${cp.words}.`] : []; });
    scenes.push(...ch.scenes);
  }
  return ScriptDraft.parse({ ...o, scenes: ground(scenes, r) });
}

export async function writeThumbnails(title: string, bigIdea: string, hook: string, props: string): Promise<ThumbnailDef[]> {
  const T = z.object({ thumbnails: z.array(ThumbnailDef).min(3) });
  const r = await askJson(T, {
    system: 'You design YouTube thumbnails for an animated stickman channel. A thumbnail is read in half a second at the size of a postage stamp: one face, one object, at most four words, one question in the viewer\'s head.',
    effort: 'low',
    prompt: `Video: ${title}\nBig idea: ${bigIdea}\nHook: ${hook}\n\nDesign 3 thumbnails with different layouts and different angles on the idea. The headline must not repeat the title, and must be true to the video.\nLayouts: big-face (huge reaction, one prop), point (character points at a prop), versus (two props compared, character torn between them), tiny-vs-huge (small character facing a giant prop).\nBackground: yellow, orange, blue, green, red, purple, pink, teal. Expressions: shocked, surprised, scared, angry, smug, confused, laughing, dizzy, skeptical, excited. Poses: shock, surprised, shrug, panic, facepalm, think, scared, celebrate, laugh.\nCast: ${Object.keys(CAST).join(', ')}. Props: ${props}\nJSON shape: {"thumbnails": [{"layout": "", "headline": "2-4 words", "highlight": "the one word to shout", "background": "", "cast": "stix", "expression": "", "pose": "", "prop": "", "propLabel": "only for props with a label, max 8 characters", "prop2": "versus only", "prop2Label": "", "idea": "why someone clicks"}]}`,
  });
  return r.thumbnails.slice(0, 3);
}
