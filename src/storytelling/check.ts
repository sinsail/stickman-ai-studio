/** The checklist every script goes through, and the list of things only the owner can decide. */
import { z } from 'zod';
import type { Report } from '../core/progress';
import {
  ScriptScene,
  type Project,
  type ProjectInput,
  type Research,
  type ScriptDraft,
  type Settings,
} from '../core/schema';
import { factSheet } from '../research';
import { askJson } from '../scriptwriter/llm';
import { creatorGuide } from './guide';
import { missingSettings } from './channel';
import { pastVideos } from './results';
import { currentReview } from './review';
import { lintScript, planFor, TONE, type Plan } from './structure';

export const CHECKLIST = [
  "The first line connects to the title's promise",
  'The main answer is not given away in the opening',
  'A new question appears around the middle',
  "The title's promise is fully answered",
  'Every fact has a source or is marked unverified',
  'No claim is stronger than its evidence',
  'The script sounds natural read aloud',
  'It does not feel like a copy of an earlier video',
  'The first line makes you stop, even with the sound off',
] as const;
const Reply = z.object({
  checks: z
    .array(
      z.object({ n: z.number().int().min(1).max(CHECKLIST.length), ok: z.boolean(), note: z.string().default('') }),
    )
    .min(CHECKLIST.length),
  fixes: z
    .array(
      z.object({
        n: z.number().int(),
        scene: z.number().int().min(1),
        lines: ScriptScene.shape.lines,
        claims: ScriptScene.shape.claims,
      }),
    )
    .default([]),
});
export type CheckResult = Project['checks'][number];

type Fix = Pick<ScriptScene, 'lines' | 'claims'> & { n: number; scene: number; visual?: string };
/** Put rewritten scenes in place. One that breaks a retention rule is refused. */
export function mend(script: ScriptDraft, fixes: Fix[], plan: Plan) {
  const problems = (s: ScriptDraft) => lintScript(s, plan, 99).length,
    mended = new Set<number>(),
    refused = new Set<number>();
  let now = script;
  for (const f of fixes) {
    if (!now.scenes[f.scene - 1]) continue;
    const next = {
      ...now,
      scenes: now.scenes.map((s, i) =>
        i === f.scene - 1 ? { ...s, lines: f.lines, claims: f.claims, visual: f.visual || s.visual } : s,
      ),
    };
    if (problems(next) > problems(now)) refused.add(f.n);
    else {
      now = next;
      mended.add(f.n);
    }
  }
  return { script: now, mended, refused };
}

/** A second reader goes through the checklist and repairs what fails. A repair that breaks a retention rule is refused. */
export async function finalCheck(
  script: ScriptDraft,
  r: Research,
  input: ProjectInput,
  settings: Settings,
  report: Report,
): Promise<{ script: ScriptDraft; checks: CheckResult[] }> {
  report({ stage: 'check', message: 'Going through the final checklist' });
  const reply = await askJson(
    Reply,
    {
      system: `You are the last reader before a script is produced. You are strict and fair: you did not write it. Go through the checklist, and for every point that fails rewrite the lines of the scenes that cause it.
- Compare each spoken claim with the numbered facts. A claim that says more than its fact, turns "linked to" into "causes", or has no fact behind it is softened or cut. If a scene keeps a claim that no fact supports, its kind is "general-knowledge", never "verified".
- Point 7 also fails when a running comparison is used before the narrator has introduced it in words. Someone who only listens must follow it.
- Point 9: the first line is also the first subtitle, shown large. Read it alone, as text. It fails when it is vague, flat, needs the picture to make sense, or has more than 12 words. If you rewrite it, set "punch" to the 1 to 3 words in a row that carry the surprise, copied exactly from it. If you rewrite scene 1 for another reason, keep its punch.
- Change as little as possible. Keep the voice, the jokes and about the same number of words. Do not touch scenes that are fine.
- Do not report a point as failed because of taste.

${creatorGuide()}`,
      effort: 'medium',
      prompt: `${TONE(input)}\nTitle: ${input.title || script.title}\nLength: ${input.duration} seconds\n\n${factSheet(r)}\n\n${pastVideos()}\n\nSCRIPT\n${script.scenes
        .map(
          (s, i) =>
            `${i + 1}. (${s.purpose}) ${s.lines.map((l) => (l.speaker === 'narrator' ? l.text : `[${l.speaker}] ${l.text}`)).join(' ')}${s.lines[0].punch ? `\n   punch: ${s.lines[0].punch}` : ''}\n   claims: ${JSON.stringify(s.claims)}`,
        )
        .join(
          '\n',
        )}\n\nFINAL CHECKLIST\n${CHECKLIST.map((c, i) => `${i + 1}. ${c}`).join('\n')}\n"The opening" is the first 30 seconds, or the first third of a Short.\nJSON shape: {"checks": [{"n": 1, "ok": true, "note": "only when it fails: what was wrong, in one plain sentence for the owner"}, all ${CHECKLIST.length}], "fixes": [{"n": 6, "scene": 1, "lines": [{"speaker": "narrator", "text": "", "emotion": "neutral", "pause": 0, "punch": "first line of scene 1 only"}], "claims": [{"text": "", "kind": "verified|general-knowledge|analogy", "fact": "F1", "source": ""}]}]}`,
    },
    (v) => v.fixes.filter((f) => f.scene > script.scenes.length).map((f) => `There is no scene ${f.scene}.`),
  );
  const {
    script: now,
    mended,
    refused,
  } = mend(script, reply.fixes, planFor(input.duration, settings.format, settings.voice.narrator));
  return {
    script: now,
    checks: CHECKLIST.map((name, i) => {
      const c = reply.checks.find((x) => x.n === i + 1);
      return {
        name,
        state: !c || c.ok ? 'pass' : mended.has(i + 1) && !refused.has(i + 1) ? 'fixed' : 'look',
        note: c && !c.ok ? c.note : '',
      };
    }),
  };
}

type Fact = Research['facts'][number];
type Claim = Project['scenes'][number]['claims'][number];
/** The fact behind a claim: by its number, or for older videos by its source. */
export function factFor(c: Claim, r?: Research): Fact | undefined {
  const n = c.fact?.match(/^F(\d+)$/i);
  if (n) return r?.facts[Number(n[1]) - 1];
  return c.source ? r?.facts.find((f) => f.source === c.source) : undefined;
}
export function sourceTable(p: Pick<Project, 'scenes' | 'research'>) {
  const seen = new Set<string>();
  return p.scenes.flatMap((s, i) =>
    s.claims
      .filter((c) => c.kind !== 'analogy' && !seen.has(c.text) && seen.add(c.text))
      .map((c) => {
        const f = factFor(c, p.research),
          ok = c.kind === 'verified' && f && f.confidence !== 'general-knowledge';
        return {
          scene: i + 1,
          claim: c.text,
          verified: Boolean(ok),
          study: ok ? [f.authors, f.year].filter(Boolean).join(', ') : '',
          link: ok ? (f.source ?? '') : '',
          limits: ok ? (f.limits ?? '') : '',
        };
      }),
  );
}
export const sceneNumber = (p: Pick<Project, 'scenes'>, id: string) => p.scenes.findIndex((s) => s.id === id) + 1;
/** What the owner still has to look at. Nothing here is decided for them. */
export function ownerCheck(p: Project): string[] {
  const long = p.script.title.length > 60,
    v = currentReview(p);
  return [
    ...(v?.facts ?? [])
      .filter((f) => f.state === 'problem')
      .map((f) => `[FACT] Scene ${sceneNumber(p, f.scene)}: "${f.says}" ${f.note}`),
    ...(v?.facts ?? [])
      .filter((f) => f.state === 'unproven')
      .map((f) => `[UNVERIFIED] Scene ${sceneNumber(p, f.scene)}: "${f.says}" ${f.note}`),
    // What the fact checker has read needs no second line.
    ...sourceTable(p)
      .filter((c) => !c.verified && (!v || v.changed.includes(p.scenes[c.scene - 1].id)))
      .map((c) => `[UNVERIFIED] Scene ${c.scene}: ${c.claim}`),
    ...(v?.answered === false ? ["A first-time viewer did not get the title's answer from this script."] : []),
    ...p.checks.filter((c) => c.state === 'look').map((c) => `${c.name}: ${c.note || 'please look at this'}`),
    ...(long ? [`The title has ${p.script.title.length} characters. Keep it only if the extra words earn it.`] : []),
    ...missingSettings().map((s) => `Channel setting not filled in: ${s}.`),
    'Choose the title and one of the three thumbnails.',
    "Check YouTube's current rules on AI disclosure before you upload.",
  ];
}
