/** The whole workflow in one place. The command line and the dashboard both call these functions. */
import fs from 'node:fs';
import path from 'node:path';
import { config, p as root } from './core/config';
import { PROP_TYPES } from './core/catalog';
import type { Report } from './core/progress';
import { DIMENSIONS, Project, ProjectInput, Settings, ThumbnailDef } from './core/schema';
import { commitProject, newId, projectDir, saveProject, writeJson } from './core/store';
import { resolveVideo } from './animation-engine/resolve';
import { checkProject } from './quality';
import { renderVideo } from './render';
import { renderFrame } from './render/engine';
import { research } from './research';
import { directScenes } from './scene-generator';
import { writeScript, writeThumbnails } from './scriptwriter';
import { brain } from './scriptwriter/llm';
import { draftFromText } from './scriptwriter/offline';
import { applyToDraft, checkFacts, claimsFor, DESCRIPTION, evidenceFor, factStatus, needsWork, passagesOf, saveSources, TITLE, type Checked, type Evidence } from './factcheck';
import { exportSubtitles } from './subtitles/export';
import { ensureVoices, pickProvider } from './voiceover';

export async function createProject(rawInput: unknown, rawSettings: unknown, report: Report): Promise<Project> {
  const input = ProjectInput.parse(rawInput), settings = Settings.parse(rawSettings);
  if (!input.topic && !input.url && !input.sourceFiles.length) throw new Error('Give a topic, a link or a source file.');
  if (brain() === 'offline' && !input.url && !input.sourceFiles.length) throw new Error('Writing about a topic needs Claude. Set ANTHROPIC_API_KEY or install Claude Code, or give a --source file to get a rough draft. To see a finished example: npm run video -- --sample');
  report({ stage: 'start', message: { anthropic: `Writing with ${config.llm.model} through the Claude API`, 'claude-code': 'Writing with Claude Code (headless)', offline: 'No Claude available: making a rough draft from the source text' }[brain()], level: brain() === 'offline' ? 'warn' : 'info' });
  const r = await research(input, report);
  if (!input.topic) input.topic = r.sources[0]?.title ?? 'Untitled';
  report({ stage: 'research', level: 'done', message: `${r.data.facts.length} facts from ${r.data.sources.length} source${r.data.sources.length === 1 ? '' : 's'}` });
  let script = brain() === 'offline' ? draftFromText(input, settings, r.sources) : await writeScript(input, settings, r.data, report);
  script.scenes = script.scenes.map((s, i) => ({ ...s, id: `s${String(i + 1).padStart(2, '0')}` }));
  let checked: Checked | undefined;
  if (input.factCheck !== 'off' && brain() !== 'offline') {
    const evidence: Evidence = { research: r.data, sources: r.sources, web: !input.sourceFiles.length };
    // A failed check must not cost the finished script. The project says that it is unchecked.
    try { checked = await checkFacts(passagesOf(script, script.scenes), evidence, report, { fix: input.factCheck === 'fix' }); script = applyToDraft(script, checked); }
    catch (e) { report({ stage: 'facts', level: 'warn', message: `The fact-check did not finish: ${(e as Error).message.slice(0, 200)} Try again with: npm run factcheck` }); }
  }
  const words = script.scenes, { scenes: _s, ...meta } = script; void _s;
  report({ stage: 'script', level: 'done', message: `"${script.title}", ${words.length} scenes` });
  settings.audio.mood = script.musicMood;
  const id = newId(script.title);
  fs.mkdirSync(projectDir(id), { recursive: true });
  writeJson(projectDir(id, 'research.json'), r.data); writeJson(projectDir(id, 'script.json'), script); saveSources(id, r.sources);
  const [scenes, thumbnails] = await Promise.all([directScenes(script, words, settings, { format: settings.format }, report), concepts(script.title, script.bigIdea, script.hooks[script.chosenHook]?.text ?? '').catch(() => fallbackThumbs(script.title))]);
  const now = new Date().toISOString();
  const p = Project.parse({ id, createdAt: now, updatedAt: now, writer: brain(), input, settings, research: r.data, factCheck: checked?.report, script: meta, scenes, thumbnails });
  await fitDuration(p, report);
  writeScriptDoc(p); commitProject(p, 'Original version');
  return p;
}
/** Check a finished project. With `fix`, wrong lines are rewritten and only those scenes are drawn again. */
export async function factCheck(before: Project, report: Report, o: { fix?: boolean } = {}): Promise<{ project: Project; changed: string[] }> {
  const p: Project = structuredClone(before), st = factStatus(p), start = passagesOf(p.script, p.scenes), known = p.factCheck?.claims.filter((c) => !st!.stale.includes(c.id));
  // Fixing builds on the last check and only looks again at what changed since. A plain check starts from nothing.
  const c = await checkFacts(start, evidenceFor(p), report, o.fix && known ? { fix: true, before: known, only: st!.stale } : { fix: Boolean(o.fix) });
  // Decisions you already made about the same words stay.
  if (known) for (const x of c.report.claims) if (known.some((k) => k.accepted && k.id === x.id && k.claim === x.claim)) x.accepted = true;
  if (o.fix && p.factCheck) c.report.fixed = [...p.factCheck.fixed, ...c.report.fixed].slice(-40);
  p.factCheck = c.report;
  const of = (id: string) => c.passages.find((q) => q.id === id), only = c.changed.filter((id) => p.scenes.some((s) => s.id === id));
  p.script.title = of(TITLE)?.text ?? p.script.title; p.script.description = of(DESCRIPTION)?.text ?? p.script.description;
  if (only.length) {
    const words = p.scenes.map(({ id, lines, purpose, visual, claims }) => (only.includes(id) ? { id, purpose, visual, lines: of(id)!.lines!, claims: claimsFor(id, c.report) } : { id, lines, purpose, visual, claims }));
    const why = Object.fromEntries(only.map((id) => [id, `The narration was corrected after a fact-check. Keep the picture as it is, but fit every cue and all on-screen text and values to the new words. ${c.report.fixed.filter((f) => f.id === id).map((f) => f.why).join(' ')}`]));
    const fresh = await directScenes(p.script, words, p.settings, { only, notes: why, current: Object.fromEntries(p.scenes.map((s) => [s.id, s])), format: p.settings.format }, report);
    p.scenes = p.scenes.map((s) => fresh.find((f) => f.id === s.id) ?? s);
    if (only.includes(p.scenes[0].id) && p.script.hooks[p.script.chosenHook]) p.script.hooks[p.script.chosenHook].text = p.scenes[0].lines[0].text;
    p.status = 'draft'; await ensureVoices(p, report);
  }
  writeScriptDoc(p);
  if (c.changed.length) commitProject(p, `Corrected ${c.changed.length} passage${c.changed.length === 1 ? '' : 's'} after a fact-check`); else saveProject(p);
  return { project: p, changed: only };
}
/** You checked a claim yourself and it is fine. Claims are numbered as listed. */
export function acceptClaim(p: Project, n: number) {
  const c = p.factCheck?.claims[n - 1]; if (!c || !needsWork(c)) throw new Error(`There is no open claim ${n}.`);
  c.accepted = true; saveProject(p); writeScriptDoc(p); return c;
}
/** Nudge the narrator's pace, within natural limits, so the video lands near the requested length. */
async function fitDuration(p: Project, report: Report) {
  await ensureVoices(p, report);
  const have = resolveVideo(p).seconds, want = p.input.duration, r = have / want;
  if (pickProvider(p) === 'silent' || (r > 0.93 && r < (p.settings.format === 'short' ? 1.01 : 1.07))) return;
  const speed = Math.round(Math.min(1.14, Math.max(0.93, r * (r > 1 ? 1.01 : 1))) * 100) / 100;
  if (speed === 1) return;
  report({ stage: 'voice', message: `Narration is ${have.toFixed(0)} s for a ${want} s video, adjusting pace` });
  p.settings.voice.speed = speed; await ensureVoices(p, report);
}
export function sampleProject(): Project {
  const src = root('templates/sample.json'); if (!fs.existsSync(src)) throw new Error('The sample project is missing.');
  const raw = JSON.parse(fs.readFileSync(src, 'utf8')), now = new Date().toISOString();
  const p = Project.parse({ ...raw, id: newId(raw.script.title), createdAt: now, updatedAt: now, status: 'draft', voices: {} });
  fs.mkdirSync(projectDir(p.id), { recursive: true }); writeScriptDoc(p); commitProject(p, 'Original version');
  return p;
}
const fallbackThumbs = (title: string) => {
  const w = title.toUpperCase().replace(/[^A-Z0-9 ?!]/g, '').split(' ').filter((x) => x.length > 3).slice(0, 2).join(' ') || 'WAIT WHAT';
  return [{ layout: 'big-face', headline: 'WAIT, WHAT?!', highlight: 'WHAT', background: 'yellow', prop: 'question' }, { layout: 'point', headline: w, highlight: w.split(' ')[0], background: 'blue', expression: 'skeptical', prop: 'magnifier' }, { layout: 'tiny-vs-huge', headline: 'HOW?!', highlight: 'HOW', background: 'orange', expression: 'scared', pose: 'surprised', prop: 'machine' }].map((t) => ThumbnailDef.parse(t));
};
async function concepts(title: string, idea: string, hook: string) {
  if (brain() === 'offline') return fallbackThumbs(title);
  const t = await writeThumbnails(title, idea, hook, Object.keys(PROP_TYPES).filter((k) => k !== 'custom').join(', '));
  for (const q of t) { if (!(q.prop in PROP_TYPES)) q.prop = 'question'; if (q.prop2 && !(q.prop2 in PROP_TYPES)) q.prop2 = 'question'; }
  return t;
}
export async function thumbnails(p: Project, report: Report, fresh = false): Promise<string[]> {
  if (fresh || p.thumbnails.length < 3) { report({ stage: 'thumbnail', message: 'Designing three concepts' }); p.thumbnails = await concepts(p.script.title, p.script.bigIdea, p.script.hooks[p.script.chosenHook]?.text ?? ''); commitProject(p, 'New thumbnails'); }
  const out: string[] = [];
  for (const [i, def] of p.thumbnails.slice(0, 3).entries()) {
    report({ stage: 'thumbnail', message: `Drawing thumbnail ${i + 1}/3`, percent: i / 3 });
    const f = projectDir(p.id, 'thumbnails', `thumbnail-${i + 1}.png`); await renderFrame('Thumbnail', { def, W: 1280, H: 720 }, f); out.push(f);
    if (p.settings.format === 'short') { const g = projectDir(p.id, 'thumbnails', `cover-${i + 1}.png`); await renderFrame('Thumbnail', { def, W: DIMENSIONS.short.width, H: DIMENSIONS.short.height }, g); out.push(g); }
  }
  return out;
}
export async function produce(p: Project, quality: 'preview' | 'final', report: Report) {
  const file = await renderVideo(p, quality, report); exportSubtitles(p);
  return { file, qc: await checkProject(p, report, { listen: quality === 'final' }) };
}
/** A readable version of everything the pipeline decided. */
export function writeScriptDoc(p: Project) {
  const c = p.script, md = [`# ${c.title}`, c.description, `**Big idea:** ${c.bigIdea}`, '## Hooks', ...c.hooks.map((h, i) => `${i + 1}. ${i === c.chosenHook ? '**(used)** ' : ''}*${h.style}*: ${h.text}${h.visual ? ` (${h.visual})` : ''}`), `## Music\n${c.musicMood}. ${c.musicNotes}`, '## Scenes',
    ...p.scenes.flatMap((s, i) => [`### Scene ${i + 1}: ${s.purpose}`, ...s.lines.map((l) => `> **${l.speaker}** (${l.emotion}): ${l.text}`), `**On screen:** ${s.visual}`, `**Background:** ${s.background.type}. **Transition:** ${s.transition}`, ...(s.sfx.length ? [`**Sound effects:** ${s.sfx.map((x) => `${x.sound} at "${x.at}"`).join(', ')}`] : []), `**Animation:** ${s.timeline.map((a) => `${a.at}: ${a.target} ${a.do}${a.to !== undefined ? ` ${a.to}` : ''}${a.into ? ` into ${a.into}` : ''}`).join('; ')}`, ...(s.claims.length ? [`**Facts:** ${s.claims.map((x) => `${x.text} [${x.kind}${x.source ? `, ${x.source}` : ''}]`).join(' ')}`] : [])]),
    ...(p.factCheck ? ['## Fact-check', `Checked ${p.factCheck.at.slice(0, 10)}${p.factCheck.web ? ' on the web' : ' against your files'}.`, factStatus(p)!.claims.map((x) => `- ${x.id}, **${x.accepted ? `${x.verdict}, accepted by you` : x.verdict}**: ${x.claim}${x.why ? ` ${x.why}` : ''}${x.url ? ` ${x.url}` : ''}`).join('\n'), ...(p.factCheck.fixed.length ? ['### Corrected', p.factCheck.fixed.map((x) => `- ${x.id}: ~~${x.before}~~ ${x.after}`).join('\n')] : [])] : []),
    ...(p.research?.sources.length ? ['## Sources', p.research.sources.map((s) => `- ${s.title} ${s.url}`).join('\n')] : [])];
  fs.writeFileSync(path.join(projectDir(p.id), 'script.md'), md.filter(Boolean).join('\n\n'));
}
export { saveProject };
