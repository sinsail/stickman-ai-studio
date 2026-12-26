/** The whole workflow in one place. The command line and the dashboard both call these functions. */
import fs from 'node:fs';
import path from 'node:path';
import { config, p as root } from './core/config';
import { withJob } from './core/job';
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
import { sceneId, writeScript, writeThumbnails } from './scriptwriter';
import { brain, UnusableReply } from './scriptwriter/llm';
import { draftFromText } from './scriptwriter/offline';
import { writePackaging, type Packaging } from './storytelling/packaging';
import { youtubeDetails } from './storytelling/youtube';
import { exportSubtitles } from './subtitles/export';
import { ensureVoices, pickProvider } from './voiceover';

const draftsDir = () => path.join(config.projects, '.drafts');
export interface Draft {
  id: string;
  createdAt: string;
  input: ProjectInput;
  settings: Settings;
  error?: string;
  /** Set once the title is known, so a resumed video finds the narration it already recorded. */
  projectId?: string;
}
/** Videos that stopped before they were finished: a lost connection, a usage limit, a closed window or a click on Stop. */
export function listDrafts(): Draft[] {
  if (!fs.existsSync(draftsDir())) return [];
  return fs
    .readdirSync(draftsDir())
    .flatMap((id) => {
      try {
        return [JSON.parse(fs.readFileSync(path.join(draftsDir(), id, 'draft.json'), 'utf8')) as Draft];
      } catch {
        return [];
      }
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
const draftDir = (id: string) => {
  if (!/^d\d+$/.test(id)) throw new Error('No such draft.');
  return path.join(draftsDir(), id);
};
export function removeDraft(id: string) {
  const file = path.join(draftDir(id), 'draft.json');
  if (fs.existsSync(file)) {
    const { projectId } = JSON.parse(fs.readFileSync(file, 'utf8')) as Draft;
    if (projectId && !fs.existsSync(projectDir(projectId, 'project.json')))
      fs.rmSync(projectDir(projectId), { recursive: true, force: true });
  }
  fs.rmSync(draftDir(id), { recursive: true, force: true });
}

export async function createProject(rawInput: unknown, rawSettings: unknown, report: Report): Promise<Project> {
  const input = ProjectInput.parse(rawInput),
    settings = Settings.parse(rawSettings);
  if (!input.topic && !input.url && !input.sourceFiles.length)
    throw new Error('Give a topic, a link or a source file.');
  if (brain() === 'offline' && !input.url && !input.sourceFiles.length)
    throw new Error(
      'Writing about a topic needs Claude. Set ANTHROPIC_API_KEY or install Claude Code, or give a --source file to get a rough draft. To see a finished example: npm run video -- --sample',
    );
  return runDraft({ id: `d${Date.now()}`, createdAt: new Date().toISOString(), input, settings }, report);
}
/** Carry on with a stopped video. Everything Claude already wrote is reused. */
export async function resumeDraft(id: string, report: Report): Promise<Project> {
  const file = path.join(draftDir(id), 'draft.json');
  if (!fs.existsSync(file)) throw new Error('That unfinished video no longer exists.');
  const d = JSON.parse(fs.readFileSync(file, 'utf8')) as Draft;
  return runDraft(
    { ...d, input: ProjectInput.parse(d.input), settings: Settings.parse(d.settings), error: undefined },
    report,
  );
}
async function runDraft(draft: Draft, report: Report): Promise<Project> {
  const dir = draftDir(draft.id),
    save = (d: Draft) => writeJson(path.join(dir, 'draft.json'), d);
  save(draft);
  try {
    const p = await withJob({ replies: path.join(dir, 'replies') }, () =>
      build(structuredClone(draft.input), structuredClone(draft.settings), report, (title) => {
        draft.projectId ??= newId(title);
        save(draft);
        return draft.projectId;
      }),
    );
    removeDraft(draft.id);
    return p;
  } catch (e) {
    // Nothing worth keeping if Claude had not answered yet.
    if (fs.existsSync(path.join(dir, 'replies'))) save({ ...draft, error: (e as Error).message });
    else removeDraft(draft.id);
    throw e;
  }
}
async function build(
  input: ProjectInput,
  settings: Settings,
  report: Report,
  claimId: (title: string) => string,
): Promise<Project> {
  report({
    stage: 'start',
    message: {
      anthropic: `Writing with ${config.llm.model} through the Claude API`,
      'claude-code': 'Writing with Claude Code (headless)',
      offline: 'No Claude available: making a rough draft from the source text',
    }[brain()],
    level: brain() === 'offline' ? 'warn' : 'info',
  });
  const r = await research(input, report);
  if (!input.topic) input.topic = r.sources[0]?.title ?? 'Untitled';
  report({
    stage: 'research',
    level: 'done',
    message: `${r.data.facts.length} facts from ${r.data.sources.length} source${r.data.sources.length === 1 ? '' : 's'}`,
  });
  const script =
    brain() === 'offline'
      ? draftFromText(input, settings, r.sources)
      : await writeScript(input, settings, r.data, report);
  const words = script.scenes.map((s, i) => ({ ...s, id: sceneId(i) })),
    { scenes: _s, ...meta } = script;
  void _s;
  report({ stage: 'script', level: 'done', message: `"${script.title}", ${words.length} scenes` });
  settings.audio.mood = script.musicMood;
  const id = claimId(script.title);
  fs.mkdirSync(projectDir(id), { recursive: true });
  writeJson(projectDir(id, 'research.json'), r.data);
  writeJson(projectDir(id, 'script.json'), script);
  /** Better titles than the working one. If the reply is unusable the script's own title and tags stay. */
  const packageDraft = async () => {
    if (brain() === 'offline') return;
    try {
      applyPackaging(meta, await writePackaging(script, narrationOf(words), input, settings, report));
    } catch (e) {
      if (!(e instanceof UnusableReply)) throw e;
    }
  };
  const [scenes, thumbnails] = await Promise.all([
    directScenes(script, words, settings, { format: settings.format }, report),
    packageDraft().then(() =>
      concepts(meta.title, script.bigIdea, script.hooks[script.chosenHook]?.text ?? '').catch(() =>
        fallbackThumbs(meta.title),
      ),
    ),
  ]);
  const now = new Date().toISOString();
  const p = Project.parse({
    id,
    createdAt: now,
    updatedAt: now,
    writer: brain(),
    input,
    settings,
    research: r.data,
    script: meta,
    scenes,
    thumbnails,
  });
  await fitDuration(p, report);
  writeScriptDoc(p);
  commitProject(p, 'Original version');
  return p;
}
const narrationOf = (scenes: Pick<Project['scenes'][number], 'lines'>[]) =>
  scenes
    .map((s) => s.lines.map((l) => (l.speaker === 'narrator' ? l.text : `[${l.speaker}] ${l.text}`)).join(' '))
    .join('\n');
function applyPackaging(to: Project['script'], k: Packaging) {
  [to.title, ...to.altTitles] = k.titles;
  to.description = k.description;
  to.tags = k.tags;
  to.hashtags = k.hashtags;
}
/** Fresh titles, description, tags and hashtags for the video as it is now. */
export async function repackage(p: Project, report: Report) {
  if (brain() === 'offline') throw new Error('New titles need Claude (Claude Code or an API key).');
  applyPackaging(p.script, await writePackaging(p.script, narrationOf(p.scenes), p.input, p.settings, report));
  writeScriptDoc(p);
  commitProject(p, 'New titles, description and tags');
  return p;
}
/** Nudge the narrator's pace, within natural limits, so the video lands near the requested length. */
async function fitDuration(p: Project, report: Report) {
  await ensureVoices(p, report);
  const have = resolveVideo(p).seconds,
    want = p.input.duration,
    r = have / want;
  if (pickProvider(p) === 'silent' || (r > 0.93 && r < (p.settings.format === 'short' ? 1.01 : 1.07))) return;
  const speed = Math.round(Math.min(1.14, Math.max(0.93, r * (r > 1 ? 1.01 : 1))) * 100) / 100;
  if (speed === 1) return;
  report({ stage: 'voice', message: `Narration is ${have.toFixed(0)} s for a ${want} s video, adjusting pace` });
  p.settings.voice.speed = speed;
  await ensureVoices(p, report);
}
export function sampleProject(): Project {
  const src = root('templates/sample.json');
  if (!fs.existsSync(src)) throw new Error('The sample project is missing.');
  const raw = JSON.parse(fs.readFileSync(src, 'utf8')),
    now = new Date().toISOString();
  const p = Project.parse({
    ...raw,
    id: newId(raw.script.title),
    createdAt: now,
    updatedAt: now,
    status: 'draft',
    voices: {},
  });
  fs.mkdirSync(projectDir(p.id), { recursive: true });
  writeScriptDoc(p);
  commitProject(p, 'Original version');
  return p;
}
const fallbackThumbs = (title: string) => {
  const w =
    title
      .toUpperCase()
      .replace(/[^A-Z0-9 ?!]/g, '')
      .split(' ')
      .filter((x) => x.length > 3)
      .slice(0, 2)
      .join(' ') || 'WAIT WHAT';
  return [
    { layout: 'big-face', headline: 'WAIT, WHAT?!', highlight: 'WHAT', background: 'yellow', prop: 'question' },
    {
      layout: 'point',
      headline: w,
      highlight: w.split(' ')[0],
      background: 'blue',
      expression: 'skeptical',
      prop: 'magnifier',
    },
    {
      layout: 'tiny-vs-huge',
      headline: 'HOW?!',
      highlight: 'HOW',
      background: 'orange',
      expression: 'scared',
      pose: 'surprised',
      prop: 'machine',
    },
  ].map((t) => ThumbnailDef.parse(t));
};
async function concepts(title: string, idea: string, hook: string) {
  if (brain() === 'offline') return fallbackThumbs(title);
  const t = await writeThumbnails(
    title,
    idea,
    hook,
    Object.keys(PROP_TYPES)
      .filter((k) => k !== 'custom')
      .join(', '),
  );
  for (const q of t) {
    if (!(q.prop in PROP_TYPES)) q.prop = 'question';
    if (q.prop2 && !(q.prop2 in PROP_TYPES)) q.prop2 = 'question';
  }
  return t;
}
export async function thumbnails(p: Project, report: Report, fresh = false): Promise<string[]> {
  if (fresh || p.thumbnails.length < 3) {
    report({ stage: 'thumbnail', message: 'Designing three concepts' });
    p.thumbnails = await concepts(p.script.title, p.script.bigIdea, p.script.hooks[p.script.chosenHook]?.text ?? '');
    commitProject(p, 'New thumbnails');
  }
  const out: string[] = [];
  for (const [i, def] of p.thumbnails.slice(0, 3).entries()) {
    report({ stage: 'thumbnail', message: `Drawing thumbnail ${i + 1}/3`, percent: i / 3 });
    const f = projectDir(p.id, 'thumbnails', `thumbnail-${i + 1}.png`);
    await renderFrame('Thumbnail', { def, W: 1280, H: 720 }, f);
    out.push(f);
    if (p.settings.format === 'short') {
      const g = projectDir(p.id, 'thumbnails', `cover-${i + 1}.png`);
      await renderFrame('Thumbnail', { def, W: DIMENSIONS.short.width, H: DIMENSIONS.short.height }, g);
      out.push(g);
    }
  }
  return out;
}
export async function produce(p: Project, quality: 'preview' | 'final', report: Report) {
  const file = await renderVideo(p, quality, report);
  exportSubtitles(p);
  const y = youtubeDetails(p);
  fs.writeFileSync(projectDir(p.id, 'youtube.txt'), `${y.title}\n\n${y.description}\n\n${y.tags.join(', ')}\n`);
  return { file, qc: await checkProject(p, report, { listen: quality === 'final' }) };
}
/** A readable version of everything the pipeline decided. */
export function writeScriptDoc(p: Project) {
  const c = p.script,
    md = [
      `# ${c.title}`,
      c.description,
      `**Big idea:** ${c.bigIdea}`,
      '## Hooks',
      ...c.hooks.map(
        (h, i) =>
          `${i + 1}. ${i === c.chosenHook ? '**(used)** ' : ''}*${h.style}*: ${h.text}${h.visual ? ` (${h.visual})` : ''}`,
      ),
      `## Music\n${c.musicMood}. ${c.musicNotes}`,
      '## Scenes',
      ...p.scenes.flatMap((s, i) => [
        `### Scene ${i + 1}: ${s.purpose}`,
        ...s.lines.map((l) => `> **${l.speaker}** (${l.emotion}): ${l.text}`),
        `**On screen:** ${s.visual}`,
        `**Background:** ${s.background.type}. **Transition:** ${s.transition}`,
        ...(s.sfx.length ? [`**Sound effects:** ${s.sfx.map((x) => `${x.sound} at "${x.at}"`).join(', ')}`] : []),
        `**Animation:** ${s.timeline.map((a) => `${a.at}: ${a.target} ${a.do}${a.to !== undefined ? ` ${a.to}` : ''}${a.into ? ` into ${a.into}` : ''}`).join('; ')}`,
        ...(s.claims.length
          ? [`**Facts:** ${s.claims.map((x) => `${x.text} [${x.kind}${x.source ? `, ${x.source}` : ''}]`).join(' ')}`]
          : []),
      ]),
      ...(p.research?.sources.length
        ? ['## Sources', p.research.sources.map((s) => `- ${s.title} ${s.url}`).join('\n')]
        : []),
    ];
  fs.writeFileSync(path.join(projectDir(p.id), 'script.md'), md.filter(Boolean).join('\n\n'));
}
export { saveProject };
