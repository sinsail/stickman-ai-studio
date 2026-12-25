import fs from 'node:fs';
import path from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';
import { unpack } from '../core/platform';
import { parseArgs } from 'node:util';
import c from 'picocolors';
import { config } from '../core/config';
import type { Progress, Report } from '../core/progress';
import type { Project } from '../core/schema';
import { commitProject, currentProjectId, history, listProjects, loadProject, projectDir, redo, restore, saveProject, undo } from '../core/store';
import { publishingRules } from '../core/publishing';
import { resolveVideo } from '../animation-engine/resolve';
import { approve, isCurrent, renderScene } from '../render';
import { closeBrowser } from '../render/engine';
import { findBrowser } from '../render/browser';
import { acceptClaim, createProject, factCheck, produce, sampleProject, thumbnails, writeScriptDoc } from '../studio';
import { brain } from '../scriptwriter/llm';
import { editProject, regenerateScene, type EditResult } from '../video-editor';
import { ensureVoices, importRecording } from '../voiceover';
import { addVoice, CHATTERBOX, chatterboxModel, closeChatterbox, ownVoices, setupChatterbox } from '../voiceover/chatterbox';
import { hasModel, MODELS } from '../voiceover/local';
import { factStatus } from '../factcheck';
import { exportSubtitles } from '../subtitles/export';
import { checkProject, type QcReport } from '../quality';

const { values: o, positionals } = parseArgs({
  allowPositionals: true, strict: true,
  options: {
    topic: { type: 'string', short: 't' }, url: { type: 'string', short: 'u' }, source: { type: 'string', short: 's', multiple: true }, audience: { type: 'string' }, duration: { type: 'string', short: 'd' }, format: { type: 'string', short: 'f' },
    tone: { type: 'string' }, complexity: { type: 'string' }, style: { type: 'string' }, voice: { type: 'string' }, provider: { type: 'string' }, project: { type: 'string', short: 'p' }, id: { type: 'string' }, regenerate: { type: 'boolean' }, instruction: { type: 'string', short: 'i' },
    final: { type: 'boolean' }, 'no-render': { type: 'boolean' }, sample: { type: 'boolean' }, new: { type: 'boolean' }, file: { type: 'string' }, clear: { type: 'boolean' }, help: { type: 'boolean', short: 'h' }, 'no-listen': { type: 'boolean' },
    'fact-check': { type: 'string' }, 'rules-checked': { type: 'boolean' }, fix: { type: 'boolean' }, accept: { type: 'string' }, model: { type: 'string' }, name: { type: 'string' },
  },
});
const [cmd = 'help', ...rest] = positionals, words = rest.join(' ').trim();
const rel = (f: string) => path.relative(process.cwd(), f) || f;
const tty = process.stdout.isTTY; let open = false, last = '', lastPct = -1;
const report: Report = (p: Progress) => {
  const bar = p.percent === undefined ? '' : ` ${'█'.repeat(Math.round(p.percent * 20)).padEnd(20, '░')} ${String(Math.round(p.percent * 100)).padStart(3)}%`;
  const mark = p.level === 'warn' ? c.yellow('!') : p.level === 'done' ? c.green('✓') : c.cyan('›');
  const line = `${mark} ${c.dim(p.stage.padEnd(9))} ${p.message}`;
  if (tty && p.percent !== undefined && !p.level) { process.stdout.write(`\r\x1b[2K${line}${c.dim(bar)}`); open = true; return; }
  const pct = Math.floor((p.percent ?? 0) * 4);
  if (!tty && line === last && pct === lastPct) return; // logs get quarter steps, not every frame
  if (open) { process.stdout.write('\n'); open = false; }
  console.log(line + (p.percent !== undefined ? c.dim(` ${Math.round(p.percent * 100)}%`) : '')); last = line; lastPct = pct;
};
const say = (s = '') => { if (open) { process.stdout.write('\n'); open = false; } console.log(s); };
const project = () => loadProject(currentProjectId(o.project));
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
const seconds = (d?: string) => { if (!d) return undefined; const m = d.trim().match(/^(\d+(?:\.\d+)?)\s*(s|sec|seconds?|m|mins?|minutes?)?$/i); if (!m) throw new Error(`Could not read the duration "${d}". Try 30s, 60s, 3m or 10m.`); const n = Number(m[1]), s = /^m/i.test(m[2] ?? '') ? n * 60 : !m[2] && n <= 20 ? n * 60 : n; if (s < 15 || s > 1200) throw new Error('Duration must be between 15 seconds and 20 minutes.'); return s; };
const one = <T extends string>(name: string, v: string | undefined, all: readonly T[]): T | undefined => { if (v === undefined) return undefined; if (!all.includes(v as T)) throw new Error(`--${name} must be one of: ${all.join(', ')}`); return v as T; };
const showQc = (q: QcReport) => { say(`\n${c.bold('Quality check')}`); for (const k of q.checks) say(`  ${{ pass: c.green('pass'), warn: c.yellow('warn'), fail: c.red('FAIL'), skip: c.dim('skip') }[k.status]}  ${k.name.padEnd(22)} ${k.detail}`); };
const scenesTable = (p: Project, mark: string[] = []) => { const v = resolveVideo(p); p.scenes.forEach((s, i) => say(`  ${mark.includes(s.id) ? c.green('●') : c.dim('·')} ${String(i + 1).padStart(2)}  ${clock(v.starts[i] / v.scenes[i].fps)}  ${s.purpose.padEnd(12)} ${s.visual.slice(0, 92)}`)); };
/** Scenes are numbered by position on screen; ids such as s04 work too. */
const pick = (p: Project, id?: string) => { if (!id) throw new Error('Which scene? Add --id 4'); const s = /^\d+$/.test(id) ? p.scenes[Number(id) - 1] : p.scenes.find((q) => q.id === id); if (!s) throw new Error(`There is no scene ${id}. This video has ${p.scenes.length} scenes.`); return s; };

async function finish(p: Project, q: 'preview' | 'final') {
  const r = await produce(p, q, report); showQc(r.qc);
  say(`\n${c.bold(q === 'final' ? 'Final video' : 'Preview')}  ${rel(r.file)}`);
  if (q === 'final') say(r.qc.ok ? `Watch it, then ${c.cyan('npm run approve')} to copy it to renders/. Nothing is published for you.` : c.red('Fix the failed checks before approving.'));
  else say(`Change it: ${c.cyan('npm run edit -- "Make the opening more dramatic"')}\nFinish it: ${c.cyan('npm run render')}`);
}
/** Ask about each rule in PUBLISHING.md. Stops at the first one that is not true yet. */
async function confirmRules(): Promise<string[]> {
  const rules = publishingRules(); if (o['rules-checked']) return rules.map((r) => r.id);
  const list = () => rules.map((r) => `  - ${r.title} ${r.text}`).join('\n');
  if (!tty || !process.stdin.isTTY) throw new Error(`Go through the publishing rules first:\n${list()}\nWhen all of them are true: npm run approve -- --rules-checked`);
  const { createInterface } = await import('node:readline/promises'), rl = createInterface({ input: process.stdin, output: process.stdout }), ok: string[] = [];
  say(`${c.bold('Before you approve')}  ${rules.length} rules from PUBLISHING.md. Answer y when it is true or does not apply.`);
  try {
    for (const [i, r] of rules.entries()) {
      say(`\n${c.dim(`${i + 1}/${rules.length}`)} ${c.bold(r.title)} ${r.text}`);
      if (!/^y(es)?$/i.test((await rl.question('y/n: ')).trim())) throw new Error(`Not approved. Sort this out first: ${r.title}`);
      ok.push(r.id);
    }
  } finally { rl.close(); }
  return ok;
}
function showFacts(p: Project) {
  const f = factStatus(p); if (!f) return;
  const where = (id: string) => { const i = p.scenes.findIndex((s) => s.id === id); return i < 0 ? id : `scene ${i + 1}`; };
  const proof = { quoted: 'quote confirmed', cited: 'the studio could not open the page, check the link', unmatched: 'quote not found word for word, check the link', none: '' };
  say(`\n${c.bold('Fact-check')}`);
  for (const x of f.claims) {
    const mark = x.accepted ? c.dim('accepted by you') : x.verdict === 'supported' ? c.green('supported') : x.verdict === 'analogy' ? c.dim('analogy') : x.verdict === 'wrong' ? c.red('WRONG') : c.yellow(x.verdict);
    say(`  ${String(x.n).padStart(2)}  ${mark}  ${c.dim(where(x.id))}  ${x.claim}`);
    if (x.verdict !== 'analogy') { if (x.verdict !== 'supported' && x.why) say(`      ${x.why}`); if (x.url || x.source) say(c.dim(`      ${x.url ?? x.source}${proof[x.evidence] ? ` (${proof[x.evidence]})` : ''}`)); }
  }
  for (const x of p.factCheck!.fixed) say(`  ${c.green('corrected')}  ${c.dim(where(x.id))}  ${c.dim(x.before)}\n             ${x.after}`);
  if (f.stale.length) say(c.yellow(`  Changed since the check: ${f.stale.map(where).join(', ')}. Run: npm run factcheck`));
  if (f.open.length) say(`\n${f.open.length} to look at. Correct them: ${c.cyan('npm run factcheck -- --fix')}   You checked one and it is fine: ${c.cyan(`npm run factcheck -- --accept ${f.open[0].n}`)}`);
}
async function afterEdit(r: EditResult) {
  writeScriptDoc(r.project);
  say(`\n${r.summary}`);
  say(r.everyScene ? c.dim('This setting changes the picture everywhere, so every scene is redrawn.') : r.changed.length ? c.dim(`${r.changed.length} of ${r.project.scenes.length} scenes changed. The rest are untouched.`) : c.dim('No pictures changed.'));
  if (r.changed.length) scenesTable(r.project, r.changed);
  say(c.dim(`Saved as version ${r.version}. Go back with: npm run undo\n`));
  if (!o['no-render']) await finish(r.project, o.final ? 'final' : 'preview');
}
const setup = async () => {
  fs.mkdirSync(config.models, { recursive: true });
  for (const k of Object.keys(MODELS) as (keyof typeof MODELS)[]) {
    if (hasModel(k)) { report({ stage: 'setup', level: 'done', message: `${MODELS[k].what} already installed` }); continue; }
    report({ stage: 'setup', message: `Downloading ${MODELS[k].what} (${MODELS[k].size})` });
    const f = path.join(config.models, `${k}.tar.bz2`);
    execFileSync('curl', ['-fL', '--retry', '3', '--progress-bar', '-o', f, MODELS[k].url], { stdio: ['ignore', 'ignore', 'inherit'] });
    report({ stage: 'setup', message: 'Unpacking, this can take a few minutes' });
    await unpack(f, config.models); fs.rmSync(f);
    report({ stage: 'setup', level: 'done', message: `${MODELS[k].what} installed` });
  }
};
const doctor = () => {
  const row = (ok: boolean | null, n: string, d: string) => say(`  ${ok ? c.green('ok  ') : ok === null ? c.dim('off ') : c.red('need')} ${n.padEnd(18)} ${d}`);
  const has = (b: string) => spawnSync(b, ['-version'], { stdio: 'ignore' }).status === 0, b = brain();
  row(Number(process.versions.node.split('.')[0]) >= 20, 'Node', process.version); row(has('ffmpeg') && has('ffprobe'), 'FFmpeg', has('ffmpeg') ? 'found' : process.platform === 'win32' ? 'winget install Gyan.FFmpeg, then open a new terminal' : 'install ffmpeg from ffmpeg.org or your package manager');
  row(b !== 'offline', 'Writing', { anthropic: `Claude API, ${config.llm.model}`, 'claude-code': 'Claude Code, headless', offline: 'none: set ANTHROPIC_API_KEY or install Claude Code' }[b]);
  row(Boolean(config.elevenlabs.key || chatterboxModel()) || hasModel('kokoro'), 'Voice', config.elevenlabs.key ? 'ElevenLabs' : chatterboxModel() ? 'Chatterbox, on this computer' : hasModel('kokoro') ? 'Kokoro, on this computer' : 'npm run setup, or set ELEVENLABS_API_KEY');
  row(chatterboxModel() ? true : null, 'Chatterbox', chatterboxModel() ? `${chatterboxModel()}${ownVoices().length ? `, your voices: ${ownVoices().join(', ')}` : ''}` : 'optional, more natural voices: npm run setup:chatterbox');
  row(hasModel('align'), 'Word timing', hasModel('align') ? 'speech model installed' : 'npm run setup'); row(hasModel('whisper') || null, 'Transcript check', hasModel('whisper') ? 'Whisper installed' : 'npm run setup');
  row(true, 'Browser', findBrowser() ?? 'Remotion downloads one on the first render'); row(process.env.STUDIO_AUDIO === 'elevenlabs' ? true : null, 'Cloud music and SFX', process.env.STUDIO_AUDIO === 'elevenlabs' ? 'ElevenLabs' : 'built-in synthesizer in use');
};
const HELP = `${c.bold('Stickman AI Studio')}

  npm run video -- --topic "How AI Actually Works" [--duration 60s] [--format short|long]
  npm run video -- --url "https://example.com/article"
  npm run video -- --source notes.pdf --duration 3m
      --audience --tone --complexity simple|medium|deep --style classic|notebook|pastel|bold
      --voice michael|bella|...   --provider chatterbox|kokoro|elevenlabs|silent   --fact-check fix|report|off   --final   --no-render   --sample
  npm run edit -- "Make the opening hook more dramatic"
  npm run scene -- --id 4                      preview one scene
  npm run scene -- --id 4 --regenerate [-i "use a kitchen metaphor"]
  npm run preview | render | subtitles | thumbnail [-- --new] | qc | approve
  npm run factcheck [-- --fix | --accept 3]    check every claim; correct mistakes; or mark one as fine
  npm run voice:add -- --file me.wav --name sam   copy a voice with Chatterbox (yours, or with permission)
  npm run voice -- --file me.wav [--id 4]      use your own recording (--clear to go back)
  npm run undo | redo | history | restore -- 3
  npm run projects                             list projects (add --project <id> to any command)
  npm run dashboard                            the same studio in your browser
  npm run setup | setup:chatterbox [-- --model nano|turbo] | doctor`;

async function main() {
  if (o.help || cmd === 'help') return say(HELP);
  switch (cmd) {
    case 'video': {
      const topic = o.topic ?? (words || undefined), duration = seconds(o.duration) ?? (o.format === 'long' ? 180 : 60), format = one('format', o.format, ['short', 'long']) ?? (duration <= 60 ? 'short' : 'long');
      const p = o.sample ? sampleProject() : await createProject(
        { topic: topic ?? '', url: o.url, sourceFiles: (o.source ?? []).map((f) => path.resolve(f)), duration, ...(o.audience && { audience: o.audience }), ...(o.tone && { tone: o.tone }), complexity: one('complexity', o.complexity, ['simple', 'medium', 'deep']), factCheck: one('fact-check', o['fact-check'], ['fix', 'report', 'off']) },
        { format, style: one('style', o.style, ['classic', 'notebook', 'pastel', 'bold']), voice: { provider: one('provider', o.provider, ['auto', 'elevenlabs', 'chatterbox', 'kokoro', 'silent']), narrator: o.voice } }, report);
      say(`\n${c.bold(p.script.title)}  ${c.dim(p.id)}`); say(`Hook: ${p.script.hooks[p.script.chosenHook]?.text ?? ''}`); scenesTable(p); showFacts(p); say(c.dim(`Full script: ${rel(projectDir(p.id, 'script.md'))}\n`));
      if (o['no-render']) return;
      await finish(p, o.final ? 'final' : 'preview');
      const t = await thumbnails(p, report); say(`${c.bold('Thumbnails')}  ${t.map(rel).join('  ')}`); return;
    }
    case 'edit': { if (!words) throw new Error('Say what to change: npm run edit -- "Make the opening more interesting"'); return afterEdit(await editProject(project(), words, report)); }
    case 'scene': {
      const p = project(); if (!o.id && !rest[0]) { scenesTable(p); return; }
      const s = pick(p, o.id ?? rest[0]);
      if (o.regenerate || o.instruction) return afterEdit(await regenerateScene(p, s.id, o.instruction ?? '', report));
      await ensureVoices(p, report, [s.id]); saveProject(p); const f = await renderScene(p, p.scenes.indexOf(s), 'preview', report); return say(`\nScene preview (no sound): ${rel(f)}`);
    }
    case 'preview': return finish(project(), 'preview');
    case 'render': return finish(project(), 'final');
    case 'subtitles': { const p = project(); await ensureVoices(p, report); saveProject(p); const s = exportSubtitles(p); return say(`${s.count} captions: ${rel(s.srt)}  ${rel(s.vtt)}`); }
    case 'thumbnail': { const t = await thumbnails(project(), report, o.new); return say(`\n${t.map(rel).join('\n')}`); }
    case 'qc': { const q = await checkProject(project(), report, { listen: !o['no-listen'] }); showQc(q); if (!q.ok) process.exitCode = 1; return; }
    case 'factcheck': {
      const p = project();
      if (o.accept) { const x = acceptClaim(p, Number(o.accept)); return say(`Marked as fine: ${x.claim}`); }
      const r = await factCheck(p, report, { fix: o.fix }); showFacts(r.project);
      if (r.changed.length) say(`\n${r.changed.length} scene${r.changed.length === 1 ? '' : 's'} corrected. See it: ${c.cyan('npm run preview')}   Go back: ${c.cyan('npm run undo')}`);
      return;
    }
    case 'voice-add': {
      const f = o.file ?? rest[0]; if (!f || !fs.existsSync(f) || !o.name) throw new Error('Give a recording and a name: npm run voice:add -- --file me.wav --name sam');
      const id = await addVoice(path.resolve(f), o.name);
      return say(`Voice "${id}" is ready. Use it: ${c.cyan(`npm run video -- --topic "..." --voice ${id}`)}\nOnly copy your own voice, or one you have permission to use.${chatterboxModel() ? '' : '\nIt needs Chatterbox: npm run setup:chatterbox'}`);
    }
    case 'setup-chatterbox': await setupChatterbox(report, one('model', o.model, Object.keys(CHATTERBOX) as (keyof typeof CHATTERBOX)[])); return doctor();
    case 'approve': { const p = project(); return say(`Approved. Your video: ${rel(approve(p, isCurrent(p, 'final') ? await confirmRules() : []))}\nNothing was uploaded; publishing is up to you.`); }
    case 'voice': {
      const p = project(), id = o.id ? pick(p, o.id).id : undefined;
      if (o.clear) { for (const k of Object.keys(p.voices)) if ((!id || k === id) && p.voices[k].provider === 'recording') delete p.voices[k]; await ensureVoices(p, report); commitProject(p, 'Back to the generated voice'); return say('Using the generated voice again.'); }
      const f = o.file ?? words; if (!f || !fs.existsSync(f)) throw new Error('Give a recording: npm run voice -- --file me.wav');
      const k = await importRecording(p, path.resolve(f), report, id); p.status = 'draft'; commitProject(p, `Own recording${id ? ` for ${id}` : ''}`); return say(`\nRecording matched to the script (${Math.round(k * 100)}% of words recognised). Animation and captions now follow your voice.\nSee it: npm run preview`);
    }
    case 'undo': { const r = undo(currentProjectId(o.project)); writeScriptDoc(r.project); return say(`Undid: ${r.undone.note}\nUnchanged scenes are cached: npm run preview`); }
    case 'redo': { const r = redo(currentProjectId(o.project)); writeScriptDoc(r.project); return say(`Redid: ${r.redone.note}`); }
    case 'restore': { const v = Number(rest[0] ?? o.id); if (!v) throw new Error('Which version? npm run restore -- 1'); writeScriptDoc(restore(currentProjectId(o.project), v)); return say(`Restored version ${v}.`); }
    case 'history': { const h = history(currentProjectId(o.project)); for (const e of h.entries) say(`${e.version === h.cursor ? c.green('●') : ' '} ${String(e.version).padStart(3)}  ${e.at.slice(0, 16).replace('T', ' ')}  ${e.note}`); return; }
    case 'projects': { const cur = listProjects().length ? currentProjectId() : ''; for (const p of listProjects()) say(`${p.id === cur ? c.green('●') : ' '} ${p.id.padEnd(50)} ${p.status.padEnd(10)} ${p.settings.format.padEnd(6)} ${p.scenes.length} scenes`); return; }
    case 'setup': await setup(); return doctor();
    case 'doctor': return doctor();
    default: throw new Error(`Unknown command "${cmd}".\n\n${HELP}`);
  }
}
try { await main(); } catch (e) { say(`\n${c.red('Stopped:')} ${(e as Error).message}`); if (process.env.DEBUG) console.error(e); process.exitCode = 1; } finally { await closeBrowser(); await closeChatterbox(); }
process.exit();
