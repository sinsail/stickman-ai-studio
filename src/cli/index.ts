import { LANGUAGE_IDS } from '../core/language';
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
import { uploadByRule, uploadVideo } from '../publish';
import { publicAccounts } from '../publish/accounts';
import type { Visibility } from '../publish/platforms';
import { approve, renderScene } from '../render';
import { findIdeas } from '../research/ideas';
import { lastPitch, makePitch, type Pitch } from '../research/pitch';
import { brain } from '../scriptwriter/llm';
import { closeBrowser } from '../render/engine';
import { checks, installActor, installClone, installModels, installNepali } from '../setup';
import { AGE_IDS } from '../storytelling/audience';
import { missingSettings, readChannel } from '../storytelling/channel';
import { APPROACHES } from '../storytelling/formats';
import { learnVoice, readGuide } from '../storytelling/guide';
import { firstTest, resultRows } from '../storytelling/results';
import { youtubeDetails } from '../storytelling/youtube';
import {
  createFromPitch,
  createProject,
  listDrafts,
  produce,
  repackage,
  resumeDraft,
  sampleProject,
  reviewProject,
  thumbnails,
  writeScriptDoc,
} from '../studio';
import { scriptNotes } from '../storytelling/review';
import { editProject, improveScript, regenerateScene, type EditResult } from '../video-editor';
import { ensureVoices, importRecording, voiceSample } from '../voiceover';
import { MY_VOICE, saveMyVoice } from '../voiceover/clone';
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
    to: { type: 'string' },
    see: { type: 'string' },
    again: { type: 'boolean' },
    country: { type: 'string' },
    pick: { type: 'string' },
    title: { type: 'string' },
    duration: { type: 'string', short: 'd' },
    format: { type: 'string', short: 'f' },
    tone: { type: 'string' },
    complexity: { type: 'string' },
    style: { type: 'string' },
    voice: { type: 'string' },
    language: { type: 'string' },
    nepali: { type: 'boolean' },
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
    copy: { type: 'string' },
    all: { type: 'boolean' },
    lifelike: { type: 'boolean' },
    help: { type: 'boolean', short: 'h' },
    'no-listen': { type: 'boolean' },
    fix: { type: 'boolean' },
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
const clock = (t: number) => {
  const s = Math.round(t);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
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
  const sent = q === 'final' ? await uploadByRule(p, 'rendered', report, r.qc) : '';
  if (sent) say(sent);
  if (q === 'final')
    say(
      r.qc.ok
        ? `Watch it, then ${c.cyan('npm run approve')} to copy it to renders/.`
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

  npm run video -- --topic "How AI Actually Works" [--duration 8m] [--format short|long]
  npm run video -- --url "https://example.com/article"
  npm run video -- --source notes.pdf --duration 3m
      --age ${AGE_IDS.join('|')}
      --language en|ne                       ne: a video in Nepali, needs "npm run setup -- --nepali"
      --take "your own opinion or story"
      --audience --tone --complexity simple|medium|deep --style classic|notebook|pastel|bold
      --voice michael|bella|...   --provider kokoro|elevenlabs|silent   --final   --no-render   --sample
      Shows three angles and five titles, then waits for you.
      --pick 1|2|3|best [--title 1..5|"your own"]   choose without being asked
  npm run ideas -- [--niche "space"] [--country US] [--age teens]   what people are curious about now
  npm run style [-- --file my-writing.docx]    your script rules, and learn your voice
  npm run results                              what your YouTube numbers say (fill them in on the dashboard)
  npm run titles                               new titles, description and tags
  npm run review [-- --fix]                    compare the script with its sources, find where viewers drift off, repair it
  npm run edit -- "Make the opening hook more dramatic"
  npm run scene -- --id 4                      preview one scene
  npm run scene -- --id 4 --regenerate [-i "use a kitchen metaphor"]
  npm run preview | render | subtitles | thumbnail [-- --new] | qc | approve
  npm run upload -- --to youtube [--see private|unlisted|public]      send an approved video to a connected account
  npm run voice -- --file me.wav [--id 4]      use your own recording (--clear to go back)
  npm run voice -- --copy me.wav               copy your voice from 15 seconds of speech, then use --voice my-voice
  npm run undo | redo | history | restore -- 3
  npm run resume                               carry on with a video that stopped halfway
  npm run projects                             list projects (add --project <id> to any command)
  npm run dashboard                            the same studio in your browser
  npm run setup | doctor                       install the free voices (--all: voice copying too, --lifelike: Aiden and Ryan, --nepali: Nepali voices) | what is missing`;

const showPitch = (p: Pitch) => {
  say(`\n${c.bold(p.input.topic.split('\n')[0])}`);
  p.angles.forEach((a, i) =>
    say(
      `\n${i + 1}. ${c.bold(APPROACHES[a.approach])}${i === p.best ? c.green('  my pick') : ''}\n   ${a.angle}\n   ${c.dim(`Answers: ${a.question}`)}`,
    ),
  );
  say(`\n${p.why}\n\n${c.bold(`Titles for angle ${p.best + 1}`)}`);
  p.titles.forEach((t, i) => say(`  ${i + 1}. ${t}`));
  say(`\n${c.bold('Main sources')}`);
  for (const s of p.research.sources.slice(0, 6)) say(`  ${s.title} ${c.dim(s.url)}`);
};
/** Stage 1 always stops. Only --pick, which is the owner's own word, goes on. */
async function choose(p: Pitch): Promise<{ angle: number; title: string } | null> {
  const number = (v: string, most: number) => {
    const n = Number(v);
    if (!Number.isInteger(n) || n < 1 || n > most) throw new Error(`Choose a number from 1 to ${most}.`);
    return n - 1;
  };
  const title = (v: string | undefined, angle: number) =>
    !v ? (angle === p.best ? p.titles[0] : '') : /^[1-5]$/.test(v) ? p.titles[Number(v) - 1] : v;
  if (o.pick) {
    const angle = o.pick === 'best' ? p.best : number(o.pick, 3);
    return { angle, title: title(o.title, angle) };
  }
  if (!process.stdin.isTTY || !tty) {
    say(`\nChoose one: ${c.cyan(`npm run video -- --pick ${p.best + 1} --title 1`)}`);
    return null;
  }
  const { createInterface } = await import('node:readline/promises'),
    ask = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const a = (await ask.question(`\nWhich angle, 1 to 3? (Enter for ${p.best + 1}, q to stop) `)).trim();
    if (/^q/i.test(a)) return null;
    const angle = a ? number(a, 3) : p.best;
    const t = angle === p.best ? await ask.question('Which title, 1 to 5, or your own words? (Enter for 1) ') : '';
    return { angle, title: title(t.trim(), angle) };
  } finally {
    ask.close();
  }
}
async function showIdeas() {
  const { ideas } = await findIdeas(
    {
      niche: o.niche ?? (cmd === 'ideas' ? words : ''),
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
  say(`\nMake one: ${c.cyan('npm run video -- --topic "..."')}`);
}

async function main() {
  if (o.help || cmd === 'help') return say(HELP);
  switch (cmd) {
    case 'video': {
      const topic = o.topic ?? (words || undefined),
        duration = seconds(o.duration) ?? (o.format === 'short' ? 60 : 480),
        format = one('format', o.format, ['short', 'long']) ?? (duration <= 60 ? 'short' : 'long');
      const source = Boolean(o.url || o.source?.length),
        input = {
          topic: topic ?? '',
          url: o.url,
          sourceFiles: (o.source ?? []).map((f) => path.resolve(f)),
          duration,
          language: one('language', o.language, LANGUAGE_IDS),
          age: one('age', o.age, AGE_IDS),
          ...(o.audience && { audience: o.audience }),
          ...(o.take && { take: o.take }),
          ...(o.tone && { tone: o.tone }),
          complexity: one('complexity', o.complexity, ['simple', 'medium', 'deep']),
        },
        settings = {
          format,
          style: one('style', o.style, ['classic', 'notebook', 'pastel', 'bold']),
          voice: {
            provider: one('provider', o.provider, ['auto', 'elevenlabs', 'kokoro', 'silent']),
            narrator: o.voice,
          },
        };
      let p: Project;
      if (o.sample) p = sampleProject();
      else if (brain() === 'offline') p = await createProject(input, settings, report);
      else {
        const old = o.pick && !topic && !source ? lastPitch() : null;
        // Without a topic: suggest some, and stop.
        if (!old && !topic && !source) return showIdeas();
        const pitch = old ?? (await makePitch(input, settings, report));
        if (!old) showPitch(pitch);
        const choice = await choose(pitch);
        if (!choice) return;
        p = await createFromPitch(choice, report);
      }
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
      return showIdeas();
    }
    case 'style': {
      if (o.file) await learnVoice([path.resolve(o.file)], '', report);
      const g = readGuide(),
        lacks = missingSettings();
      say(`\n${c.bold('Your channel')}\n${JSON.stringify(readChannel(), null, 2)}`);
      if (lacks.length) say(c.yellow(`Not filled in: ${lacks.join(', ')}. Do it on the dashboard, under My style.`));
      return say(
        `\n${g.rules}\n\n${c.bold('Your voice')}\n${g.voice || 'Not learned yet: npm run style -- --file my-writing.docx'}`,
      );
    }
    case 'results': {
      const rows = resultRows(),
        t = firstTest(rows),
        n = (v: number | null) => (v === null ? '-' : `${v}%`).padStart(6);
      say(`\n${c.bold('Clicks  At 30s  Viewed')}`);
      for (const r of rows)
        say(
          `${n(r.ctr)}  ${n(r.at30)}  ${n(r.viewed)}  ${r.title}\n${c.dim(`${' '.repeat(24)}${r.reading || 'No numbers yet.'}`)}`,
        );
      return say(`\nFirst test: ${t.made} of 6 videos made.`);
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
    case 'review': {
      if (o.fix) return afterEdit(await improveScript(project(), report));
      const p = project();
      await reviewProject(p, report);
      const v = scriptNotes(p)!;
      say(
        `\n${c.bold('Facts')}  ${v.confirmed} found in their sources, ${v.common} common knowledge, ${v.unproven} not proven, ${v.problems} wrong or too strong`,
      );
      for (const f of v.facts)
        if (f.state === 'problem' || f.state === 'unproven')
          say(
            `  ${f.state === 'problem' ? c.red('wrong') : c.yellow('open ')} scene ${f.n}: "${f.says}" ${c.dim(f.note)}`,
          );
      say(`\n${c.bold('Attention')}  the next scene was wanted after ${v.strong} of ${v.read}`);
      for (const s of v.weak) say(`  ${c.yellow('weak ')} scene ${s.n}: ${s.why} ${c.dim(s.lost)}`);
      say(
        `\n${c.bold('What a viewer took away')}  ${v.takeaway}${v.answered ? '' : c.red('  (the title was not answered)')}`,
      );
      return say(`\nRepair it: ${c.cyan('npm run review -- --fix')}`);
    }
    case 'qc': {
      const q = await checkProject(project(), report, { listen: !o['no-listen'] });
      showQc(q);
      if (!q.ok) process.exitCode = 1;
      return;
    }
    case 'approve': {
      const p = project();
      say(`Approved. Your video: ${rel(approve(p))}`);
      return say((await uploadByRule(p, 'approved', report)) || 'To upload it: npm run upload');
    }
    case 'upload': {
      const all = publicAccounts(),
        to = (o.to ?? '').toLowerCase();
      if (!all.length) throw new Error('No accounts are connected. Start the studio (npm start) and open Setup.');
      const accounts = all.filter((a) => to && (a.platform === to || a.name.toLowerCase() === to));
      if (!accounts.length)
        return say(
          `Your accounts:\n${all.map((a) => `  ${a.platform}: ${a.name}`).join('\n')}\n\nChoose one by platform or name: npm run upload -- --to youtube [--see private|unlisted|public]`,
        );
      return say(
        await uploadVideo(
          project(),
          { accounts: accounts.map((a) => a.id), visibility: (o.see ?? 'private') as Visibility, again: o.again },
          report,
        ),
      );
    }
    case 'voice': {
      if (o.copy) {
        if (!fs.existsSync(o.copy)) throw new Error('Give a recording: npm run voice -- --copy me.wav');
        say('Only copy your own voice, or one whose owner said yes.');
        await saveMyVoice(path.resolve(o.copy));
        await installModels(report);
        await installClone(report);
        return say(
          `\nYour voice is ready. Hear it: ${rel(await voiceSample(MY_VOICE))}\nUse it: npm run video -- "your topic" --voice ${MY_VOICE}`,
        );
      }
      const p = project(),
        id = o.id ? pick(p, o.id).id : undefined;
      if (o.clear) {
        for (const k of Object.keys(p.voices))
          if ((!id || k === id) && p.voices[k].provider === 'recording') delete p.voices[k];
        await ensureVoices(p, report);
        p.status = 'draft';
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
      if (o.all) await installClone(report);
      if (o.nepali) await installNepali(report);
      if (o.lifelike) await installActor(report);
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
