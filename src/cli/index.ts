import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import c from 'picocolors';
import type { Progress, Report } from '../core/progress';
import type { Project } from '../core/schema';
import {
  commitProject,
  currentProjectId,
  history,
  listProjects,
  loadProject,
  projectDir,
  redo,
  restore,
  saveProject,
  undo,
} from '../core/store';
import { resolveVideo } from '../animation-engine/resolve';
import { approve, renderScene } from '../render';
import { findIdeas } from '../research/ideas';
import { closeBrowser } from '../render/engine';
import { checks, installModels } from '../setup';
import { AGE_IDS } from '../storytelling/audience';
import { learnVoice, readGuide } from '../storytelling/guide';
import { youtubeDetails } from '../storytelling/youtube';
import {
  createProject,
  listDrafts,
  produce,
  repackage,
  resumeDraft,
  sampleProject,
  thumbnails,
  writeScriptDoc,
} from '../studio';
import { editProject, regenerateScene, type EditResult } from '../video-editor';
import { ensureVoices, importRecording } from '../voiceover';
import { exportSubtitles } from '../subtitles/export';
import { checkProject, type QcReport } from '../quality';

const { values: o, positionals } = parseArgs({
  allowPositionals: true,
  strict: true,
  options: {
    topic: { type: 'string', short: 't' },
    url: { type: 'string', short: 'u' },
    source: { type: 'string', short: 's', multiple: true },
    age: { type: 'string' },
    audience: { type: 'string' },
    take: { type: 'string' },
    niche: { type: 'string' },
    country: { type: 'string' },
    duration: { type: 'string', short: 'd' },
    format: { type: 'string', short: 'f' },
    tone: { type: 'string' },
    complexity: { type: 'string' },
    style: { type: 'string' },
    voice: { type: 'string' },
    provider: { type: 'string' },
    project: { type: 'string', short: 'p' },
    id: { type: 'string' },
    regenerate: { type: 'boolean' },
    instruction: { type: 'string', short: 'i' },
    final: { type: 'boolean' },
    'no-render': { type: 'boolean' },
    sample: { type: 'boolean' },
    new: { type: 'boolean' },
    file: { type: 'string' },
    clear: { type: 'boolean' },
    help: { type: 'boolean', short: 'h' },
    'no-listen': { type: 'boolean' },
  },
});
const [cmd = 'help', ...rest] = positionals,
  words = rest.join(' ').trim();
const rel = (f: string) => path.relative(process.cwd(), f) || f;
const tty = process.stdout.isTTY;
let open = false,
  last = '',
  lastPct = -1;
const report: Report = (p: Progress) => {
  const bar =
    p.percent === undefined
      ? ''
      : ` ${'█'.repeat(Math.round(p.percent * 20)).padEnd(20, '░')} ${String(Math.round(p.percent * 100)).padStart(3)}%`;
  const mark = p.level === 'warn' ? c.yellow('!') : p.level === 'done' ? c.green('✓') : c.cyan('›');
  const line = `${mark} ${c.dim(p.stage.padEnd(9))} ${p.message}`;
  if (tty && p.percent !== undefined && !p.level) {
    process.stdout.write(`\r\x1b[2K${line}${c.dim(bar)}`);
    open = true;
    return;
  }
  const pct = Math.floor((p.percent ?? 0) * 4);
  if (!tty && line === last && pct === lastPct) return; // logs get quarter steps, not every frame
  if (open) {
    process.stdout.write('\n');
    open = false;
  }
  console.log(line + (p.percent !== undefined ? c.dim(` ${Math.round(p.percent * 100)}%`) : ''));
  last = line;
  lastPct = pct;
};
const say = (s = '') => {
  if (open) {
    process.stdout.write('\n');
    open = false;
  }
  console.log(s);
};
const project = () => loadProject(currentProjectId(o.project));
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
const seconds = (d?: string) => {
  if (!d) return undefined;
  const m = d.trim().match(/^(\d+(?:\.\d+)?)\s*(s|sec|seconds?|m|mins?|minutes?)?$/i);
  if (!m) throw new Error(`Could not read the duration "${d}". Try 30s, 60s, 3m or 10m.`);
  const n = Number(m[1]),
    s = /^m/i.test(m[2] ?? '') ? n * 60 : !m[2] && n <= 20 ? n * 60 : n;
  if (s < 15 || s > 1200) throw new Error('Duration must be between 15 seconds and 20 minutes.');
  return s;
};
const one = <T extends string>(name: string, v: string | undefined, all: readonly T[]): T | undefined => {
  if (v === undefined) return undefined;
  if (!all.includes(v as T)) throw new Error(`--${name} must be one of: ${all.join(', ')}`);
  return v as T;
};
const showQc = (q: QcReport) => {
  say(`\n${c.bold('Quality check')}`);
  for (const k of q.checks)
    say(
      `  ${{ pass: c.green('pass'), warn: c.yellow('warn'), fail: c.red('FAIL'), skip: c.dim('skip') }[k.status]}  ${k.name.padEnd(22)} ${k.detail}`,
    );
};
const scenesTable = (p: Project, mark: string[] = []) => {
  const v = resolveVideo(p);
  p.scenes.forEach((s, i) =>
    say(
      `  ${mark.includes(s.id) ? c.green('●') : c.dim('·')} ${String(i + 1).padStart(2)}  ${clock(v.starts[i] / v.scenes[i].fps)}  ${s.purpose.padEnd(12)} ${s.visual.slice(0, 92)}`,
    ),
  );
};
/** Scenes are numbered by position on screen; ids such as s04 work too. */
const pick = (p: Project, id?: string) => {
  if (!id) throw new Error('Which scene? Add --id 4');
  const s = /^\d+$/.test(id) ? p.scenes[Number(id) - 1] : p.scenes.find((q) => q.id === id);
  if (!s) throw new Error(`There is no scene ${id}. This video has ${p.scenes.length} scenes.`);
  return s;
};

async function finish(p: Project, q: 'preview' | 'final') {
  const r = await produce(p, q, report);
  showQc(r.qc);
  say(`\n${c.bold(q === 'final' ? 'Final video' : 'Preview')}  ${rel(r.file)}`);
  if (q === 'final')
    say(
      r.qc.ok
        ? `Watch it, then ${c.cyan('npm run approve')} to copy it to renders/. Nothing is published for you.`
        : c.red('Fix the failed checks before approving.'),
    );
  else
    say(
      `Change it: ${c.cyan('npm run edit -- "Make the opening more dramatic"')}\nFinish it: ${c.cyan('npm run render')}`,
    );
}
async function afterEdit(r: EditResult) {
  writeScriptDoc(r.project);
  say(`\n${r.summary}`);
  say(
    r.everyScene
      ? c.dim('This setting changes the picture everywhere, so every scene is redrawn.')
      : r.changed.length
        ? c.dim(`${r.changed.length} of ${r.project.scenes.length} scenes changed. The rest are untouched.`)
        : c.dim('No pictures changed.'),
  );
  if (r.changed.length) scenesTable(r.project, r.changed);
  say(c.dim(`Saved as version ${r.version}. Go back with: npm run undo\n`));
  if (!o['no-render']) await finish(r.project, o.final ? 'final' : 'preview');
}
const doctor = () => {
  const mark = { ok: c.green('ok  '), missing: c.red('need'), optional: c.dim('off ') };
  say('');
  for (const x of checks()) say(`  ${mark[x.state]} ${x.name.padEnd(24)} ${x.detail}`);
};
const HELP = `${c.bold('Stickman AI Studio')}

  npm run video -- --topic "How AI Actually Works" [--duration 60s] [--format short|long]
  npm run video -- --url "https://example.com/article"
  npm run video -- --source notes.pdf --duration 3m
      --age ${AGE_IDS.join('|')}
      --take "your own opinion or story"
      --audience --tone --complexity simple|medium|deep --style classic|notebook|pastel|bold
      --voice michael|bella|...   --provider kokoro|elevenlabs|silent   --final   --no-render   --sample
  npm run ideas -- [--niche "space"] [--country US] [--age teens]   what people are curious about now
  npm run style [-- --file my-writing.docx]    your script rules, and learn your voice
  npm run titles                               new titles, description and tags
  npm run edit -- "Make the opening hook more dramatic"
  npm run scene -- --id 4                      preview one scene
  npm run scene -- --id 4 --regenerate [-i "use a kitchen metaphor"]
  npm run preview | render | subtitles | thumbnail [-- --new] | qc | approve
  npm run voice -- --file me.wav [--id 4]      use your own recording (--clear to go back)
  npm run undo | redo | history | restore -- 3
  npm run resume                               carry on with a video that stopped halfway
  npm run projects                             list projects (add --project <id> to any command)
  npm run dashboard                            the same studio in your browser
  npm run setup | doctor`;

async function main() {
  if (o.help || cmd === 'help') return say(HELP);
  switch (cmd) {
    case 'video': {
      const topic = o.topic ?? (words || undefined),
        duration = seconds(o.duration) ?? (o.format === 'long' ? 180 : 60),
        format = one('format', o.format, ['short', 'long']) ?? (duration <= 60 ? 'short' : 'long');
      const p = o.sample
        ? sampleProject()
        : await createProject(
            {
              topic: topic ?? '',
              url: o.url,
              sourceFiles: (o.source ?? []).map((f) => path.resolve(f)),
              duration,
              age: one('age', o.age, AGE_IDS),
              ...(o.audience && { audience: o.audience }),
              ...(o.take && { take: o.take }),
              ...(o.tone && { tone: o.tone }),
              complexity: one('complexity', o.complexity, ['simple', 'medium', 'deep']),
            },
            {
              format,
              style: one('style', o.style, ['classic', 'notebook', 'pastel', 'bold']),
              voice: {
                provider: one('provider', o.provider, ['auto', 'elevenlabs', 'kokoro', 'silent']),
                narrator: o.voice,
              },
            },
            report,
          );
      say(`\n${c.bold(p.script.title)}  ${c.dim(p.id)}`);
      say(`Hook: ${p.script.hooks[p.script.chosenHook]?.text ?? ''}`);
      scenesTable(p);
      say(c.dim(`Full script: ${rel(projectDir(p.id, 'script.md'))}\n`));
      if (o['no-render']) return;
      await finish(p, o.final ? 'final' : 'preview');
      const t = await thumbnails(p, report);
      say(`${c.bold('Thumbnails')}  ${t.map(rel).join('  ')}`);
      return;
    }
    case 'ideas': {
      const { ideas } = await findIdeas(
        {
          niche: o.niche ?? words,
          country: o.country?.toUpperCase(),
          age: one('age', o.age, AGE_IDS),
          format: one('format', o.format, ['short', 'long']),
        },
        report,
      );
      for (const [i, x] of ideas.entries()) {
        say(`\n${i + 1}. ${c.bold(x.topic)}  ${c.dim(x.timing)}\n   ${x.angle}\n   ${c.dim(x.why)}`);
        for (const e of x.evidence) say(`   ${c.dim(e.url)}`);
      }
      return say(`\nMake one: ${c.cyan('npm run video -- --topic "..."')}`);
    }
    case 'style': {
      if (o.file) await learnVoice([path.resolve(o.file)], '', report);
      const g = readGuide();
      return say(
        `\n${g.rules}\n\n${c.bold('Your voice')}\n${g.voice || 'Not learned yet: npm run style -- --file my-writing.docx'}`,
      );
    }
    case 'titles': {
      const y = youtubeDetails(await repackage(project(), report));
      return say(
        `\n${[y.title, ...y.altTitles].map((t, i) => `${i + 1}. ${t}`).join('\n')}\n\n${y.description}\n\n${y.tags.join(', ')}`,
      );
    }
    case 'resume': {
      const drafts = listDrafts(),
        d = rest[0] ? drafts.find((x) => x.id === rest[0]) : drafts[0];
      if (!d) throw new Error('There is no unfinished video.');
      const p = await resumeDraft(d.id, report);
      await finish(p, 'preview');
      await thumbnails(p, report);
      return;
    }
    case 'edit': {
      if (!words) throw new Error('Say what to change: npm run edit -- "Make the opening more interesting"');
      return afterEdit(await editProject(project(), words, report));
    }
    case 'scene': {
      const p = project();
      if (!o.id && !rest[0]) {
        scenesTable(p);
        return;
      }
      const s = pick(p, o.id ?? rest[0]);
      if (o.regenerate || o.instruction) return afterEdit(await regenerateScene(p, s.id, o.instruction ?? '', report));
      await ensureVoices(p, report, [s.id]);
      saveProject(p);
      const f = await renderScene(p, p.scenes.indexOf(s), 'preview', report);
      return say(`\nScene preview (no sound): ${rel(f)}`);
    }
    case 'preview':
      return finish(project(), 'preview');
    case 'render':
      return finish(project(), 'final');
    case 'subtitles': {
      const p = project();
      await ensureVoices(p, report);
      saveProject(p);
      const s = exportSubtitles(p);
      return say(`${s.count} captions: ${rel(s.srt)}  ${rel(s.vtt)}`);
    }
    case 'thumbnail': {
      const t = await thumbnails(project(), report, o.new);
      return say(`\n${t.map(rel).join('\n')}`);
    }
    case 'qc': {
      const q = await checkProject(project(), report, { listen: !o['no-listen'] });
      showQc(q);
      if (!q.ok) process.exitCode = 1;
      return;
    }
    case 'approve':
      return say(`Approved. Your video: ${rel(approve(project()))}\nNothing was uploaded; publishing is up to you.`);
    case 'voice': {
      const p = project(),
        id = o.id ? pick(p, o.id).id : undefined;
      if (o.clear) {
        for (const k of Object.keys(p.voices))
          if ((!id || k === id) && p.voices[k].provider === 'recording') delete p.voices[k];
        await ensureVoices(p, report);
        commitProject(p, 'Back to the generated voice');
        return say('Using the generated voice again.');
      }
      const f = o.file ?? words;
      if (!f || !fs.existsSync(f)) throw new Error('Give a recording: npm run voice -- --file me.wav');
      const k = await importRecording(p, path.resolve(f), report, id);
      p.status = 'draft';
      commitProject(p, `Own recording${id ? ` for ${id}` : ''}`);
      return say(
        `\nRecording matched to the script (${Math.round(k * 100)}% of words recognised). Animation and captions now follow your voice.\nSee it: npm run preview`,
      );
    }
    case 'undo': {
      const r = undo(currentProjectId(o.project));
      writeScriptDoc(r.project);
      return say(`Undid: ${r.undone.note}\nUnchanged scenes are cached: npm run preview`);
    }
    case 'redo': {
      const r = redo(currentProjectId(o.project));
      writeScriptDoc(r.project);
      return say(`Redid: ${r.redone.note}`);
    }
    case 'restore': {
      const v = Number(rest[0] ?? o.id);
      if (!v) throw new Error('Which version? npm run restore -- 1');
      writeScriptDoc(restore(currentProjectId(o.project), v));
      return say(`Restored version ${v}.`);
    }
    case 'history': {
      const h = history(currentProjectId(o.project));
      for (const e of h.entries)
        say(
          `${e.version === h.cursor ? c.green('●') : ' '} ${String(e.version).padStart(3)}  ${e.at.slice(0, 16).replace('T', ' ')}  ${e.note}`,
        );
      return;
    }
    case 'projects': {
      const cur = listProjects().length ? currentProjectId() : '';
      for (const p of listProjects())
        say(
          `${p.id === cur ? c.green('●') : ' '} ${p.id.padEnd(50)} ${p.status.padEnd(10)} ${p.settings.format.padEnd(6)} ${p.scenes.length} scenes`,
        );
      return;
    }
    case 'setup':
      await installModels(report);
      return doctor();
    case 'doctor':
      return doctor();
    default:
      throw new Error(`Unknown command "${cmd}".\n\n${HELP}`);
  }
}
try {
  await main();
} catch (e) {
  say(`\n${c.red('Stopped:')} ${(e as Error).message}`);
  if (process.env.DEBUG) console.error(e);
  process.exitCode = 1;
} finally {
  await closeBrowser();
}
process.exit();
