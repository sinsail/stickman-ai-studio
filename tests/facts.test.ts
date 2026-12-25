import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-facts-'));
process.env.STUDIO_PROJECTS_DIR = path.join(tmp, 'projects'); process.env.STUDIO_VOICES_DIR = path.join(tmp, 'voices'); process.env.STUDIO_MODELS_DIR = path.join(tmp, 'models'); process.env.STUDIO_LLM = 'claude-code';
// A stand-in for the "claude" command: it answers each request with the next reply in a file. No live calls.
const fake = path.join(tmp, 'claude'), queue = path.join(tmp, 'replies.json'), log = path.join(tmp, 'asked.jsonl');
fs.writeFileSync(fake, `#!/usr/bin/env node
const fs = require('fs'); if (process.argv.includes('--version')) process.exit(0);
let q = ''; process.stdin.on('data', (d) => (q += d)).on('end', () => { const r = JSON.parse(fs.readFileSync(${JSON.stringify(queue)})), next = r.shift(); fs.writeFileSync(${JSON.stringify(queue)}, JSON.stringify(r)); fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({ q, args: process.argv.slice(2) }) + '\\n'); console.log(JSON.stringify({ result: JSON.stringify(next) })); });`, { mode: 0o755 });
process.env.CLAUDE_BIN = fake;
const replies = (...r: unknown[]) => { fs.writeFileSync(queue, JSON.stringify(r)); fs.rmSync(log, { force: true }); };
const asked = () => fs.readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l) as { q: string; args: string[] });

const { hasQuote, isPublic, Library, webLink } = await import('../src/factcheck/evidence');
const { applyToDraft, checkFacts, confirm, factStatus, passagesOf } = await import('../src/factcheck');
const { confirmFacts, textOf } = await import('../src/research');
const { ground } = await import('../src/scriptwriter');
const { Project, Research, ScriptDraft, ScriptScene } = await import('../src/core/schema');
const { acceptClaim } = await import('../src/studio');
const { checkProject } = await import('../src/quality');
const { takeScore, takeHash } = await import('../src/voiceover');
const { addVoice, ownVoices, refKey, voiceRef } = await import('../src/voiceover/chatterbox');
const { stretch, writeWav, SR } = await import('../src/audio/pcm');
const posix = { skip: process.platform === 'win32' ? 'the stand-in command needs a Unix shell' : false };
const PAGE = 'Octopuses have three hearts. The systemic heart, which feeds the body, stops beating while the animal swims. About 1,300 were counted in 2019.';
const lib = () => new Library([], async (u) => (u.includes('gone') ? { gone: true } : u.includes('closed') ? { closed: true } : { text: PAGE }));

test('a quote is found despite punctuation, but never with another number or a missing "not"', () => {
  assert.ok(hasQuote(PAGE, 'The systemic heart — which feeds the body — stops beating…'));
  assert.ok(hasQuote(PAGE, 'About 1300 were counted in 2019'));
  assert.ok(!hasQuote(PAGE, 'About 1,400 were counted in 2019'));
  assert.ok(!hasQuote(PAGE, 'three hearts'), 'too short to prove anything');
  const long = 'the heart does not stop beating while the animal swims through cold water in the winter months of the year';
  assert.ok(!hasQuote(long.replace('does not stop', 'does stop'), long));
});
test('links suggested by the model can only be public web pages', async () => {
  for (const u of ['http://127.0.0.1/a', 'http://localhost/', 'http://192.168.1.1/', 'http://169.254.169.254/latest', 'http://[::1]/', 'http://[::ffff:127.0.0.1]/', 'http://2130706433/', 'http://nas.local/', 'https://example.com:8443/', 'file:///etc/passwd', 'javascript:alert(1)']) assert.equal(await isPublic(u), false, u);
  assert.equal(await isPublic('http://93.184.216.34/'), true); assert.equal(webLink('javascript:alert(1)'), undefined);
});
test('page text keeps neighbouring blocks apart and leaves scripts out', async () => {
  assert.equal((await textOf(Buffer.from('<html><body><script>x()</script><p>One two.</p><p>Three</p></body></html>'), 'text/html')).replace(/\s+/g, ' '), 'One two. Three');
});
test('research facts lose their standing when the quote is not in the document or the page does not exist', async () => {
  const doc = new Library([{ title: 'Doc', url: '', text: PAGE }]);
  const a = Research.parse({ facts: [{ text: 'x', source: 'Doc', confidence: 'source', quote: 'Octopuses have three hearts. The systemic heart' }, { text: 'y', source: 'Doc', confidence: 'source', quote: 'Octopuses can hold their breath for nine days' }] });
  await confirmFacts(a, doc, () => {}); assert.deepEqual(a.facts.map((f) => [f.confidence, f.confirmed]), [['source', true], ['general-knowledge', undefined]]);
  const b = Research.parse({ facts: [{ text: 'x', source: 'https://a.com/gone', confidence: 'web' }, { text: 'y', source: 'https://a.com/closed', confidence: 'web' }] });
  await confirmFacts(b, lib(), () => {}); assert.deepEqual(b.facts.map((f) => [f.confidence, f.source]), [['general-knowledge', undefined], ['web', 'https://a.com/closed']]);
});
test('"verified" must point at a sourced fact', () => {
  const r = Research.parse({ facts: [{ text: 'a', source: 'https://a.com', confidence: 'web' }, { text: 'b', confidence: 'general-knowledge' }] });
  const [s] = ground([ScriptScene.parse({ purpose: 'story', lines: [{ text: 'x' }], claims: [{ text: '1', kind: 'verified', facts: ['F1'] }, { text: '2', kind: 'verified', facts: ['F2'], source: 'made up' }, { text: '3', kind: 'verified', facts: ['F9'] }, { text: '4', kind: 'analogy' }] })], r);
  assert.deepEqual(s.claims.map((c) => [c.kind, c.source]), [['verified', 'https://a.com'], ['general-knowledge', undefined], ['general-knowledge', undefined], ['analogy', undefined]]);
});
test('a verdict is only as good as its evidence', async () => {
  const c = (x: object) => confirm({ id: 's01', claim: 'c', why: '', ...x } as never, lib());
  assert.equal((await c({ verdict: 'supported', url: 'https://a.com', quote: 'Octopuses have three hearts. The systemic heart' })).evidence, 'quoted');
  assert.equal((await c({ verdict: 'supported', url: 'https://a.com/gone', quote: 'Octopuses have three hearts. The systemic heart' })).verdict, 'unverified');
  assert.equal((await c({ verdict: 'supported' })).verdict, 'unverified');
  assert.equal((await c({ verdict: 'supported', url: 'https://a.com', quote: 'Something else entirely is written here' })).evidence, 'unmatched');
  const w = await c({ verdict: 'wrong', correction: 'an invented correction' }); assert.equal(w.verdict, 'unverified'); assert.equal(w.correction, undefined);
});

const draft = () => ScriptDraft.parse({ title: 'T', hooks: [{ text: 'a' }, { text: 'b' }, { text: 'c' }], scenes: [{ id: 's01', purpose: 'hook', lines: [{ text: 'Two hearts stop when it swims.', emotion: 'dramatic', pause: 0.4 }] }, { id: 's02', purpose: 'ending', lines: [{ speaker: 'pip', text: 'Wow' }] }] });
const Q = { url: 'https://a.com', quote: 'The systemic heart, which feeds the body, stops beating' };
test('a wrong line is corrected, checked again, and nothing else changes', posix, async () => {
  const d = draft(); replies({ claims: [{ id: 's01', claim: 'Two hearts stop', verdict: 'wrong', why: 'Only one does.', correction: 'One stops', ...Q }] }, { passages: [{ id: 's01', lines: [{ speaker: 'narrator', text: 'One heart stops when it swims.' }] }] }, { claims: [{ id: 's01', claim: 'One heart stops', verdict: 'supported', ...Q }] });
  const c = await checkFacts(passagesOf(d, d.scenes), { sources: [], web: true }, () => {}, { fix: true, lib: lib() }), out = applyToDraft(d, c);
  assert.deepEqual(c.changed, ['s01']); assert.equal(out.scenes[0].lines[0].text, 'One heart stops when it swims.'); assert.equal(out.scenes[0].lines[0].emotion, 'dramatic'); assert.equal(out.scenes[0].lines[0].pause, 0.4); assert.deepEqual(out.scenes[1].lines, d.scenes[1].lines); assert.equal(out.hooks[0].text, 'One heart stops when it swims.');
  assert.deepEqual(c.report.claims.map((x) => [x.verdict, x.evidence]), [['supported', 'quoted']]); assert.equal(c.report.fixed[0].before, 'Two hearts stop when it swims.');
  const a = asked(); assert.equal(a.length, 3); assert.ok(a[0].args.includes('WebSearch,WebFetch')); assert.ok(!a[1].args.includes('WebSearch,WebFetch'));
});
test('supplied files are never searched for on the web', posix, async () => {
  const d = draft(); replies({ claims: [] }); await checkFacts(passagesOf(d, d.scenes), { sources: [{ title: 'Secret plan', url: '', text: PAGE }], web: false }, () => {}, { fix: false });
  assert.ok(!asked()[0].args.includes('WebSearch,WebFetch')); assert.match(asked()[0].q, /Secret plan/);
});
const project = (extra = {}) => Project.parse({ id: 'facts', createdAt: '', updatedAt: '', input: { topic: 'x' }, settings: { voice: { provider: 'silent' } }, script: { title: 'T', hooks: [1, 2, 3].map((n) => ({ text: `h${n}` })) }, scenes: draft().scenes, ...extra });
test('a wrong claim blocks approval until it is fixed or accepted, and an edit makes the check stale', posix, async () => {
  const p = project(), wrong = { claims: [{ id: 's01', claim: 'Two hearts stop', verdict: 'wrong', why: 'Only one does.', ...Q }] };
  const facts = async () => (await checkProject(p, () => {}, { listen: false })).checks.find((k) => k.name === 'Facts')!;
  assert.equal((await facts()).status, 'warn');
  replies(wrong); p.factCheck = (await checkFacts(passagesOf(p.script, p.scenes), { sources: [], web: true }, () => {}, { fix: false, lib: lib() })).report;
  assert.equal((await facts()).status, 'fail'); assert.throws(() => acceptClaim(p, 2)); acceptClaim(p, 1); assert.equal((await facts()).status, 'pass');
  p.scenes[1].lines[0].text = 'Ten thousand of them'; assert.deepEqual(factStatus(p)!.stale, ['s02']); assert.equal((await facts()).status, 'warn');
});

test('garbled, repeated or run-on speech scores below a clean take', () => {
  const s = 'the heart stops when it swims'.split(' '), script = s.map((w) => ({ w, line: 0 })), say = (w: string[]) => w.map((x, i) => ({ w: x, s: i * 0.3, e: i * 0.3 + 0.2 }));
  assert.ok(takeScore(script, say(s), 1.9, 2) >= 0.85);
  assert.ok(takeScore(script, say([...s, ...s]), 3.7, 2) < 0.85); assert.ok(takeScore(script, say(s.slice(0, 3)), 1, 2) < 0.85); assert.ok(takeScore(script, say(s), 9, 2) < 0.85);
});
test('your own recording becomes a voice, and replacing it speaks the lines again', async () => {
  const f = path.join(tmp, 'me.wav'), tone = (hz: number, s: number) => Float32Array.from({ length: 24000 * s }, (_, i) => Math.sin((i / 24000) * hz * 6.28) * 0.3), none = () => undefined;
  await writeWav(f, tone(200, 3), 24000); await assert.rejects(addVoice(f, 'Sam'), /at least 6 s/);
  await writeWav(f, tone(200, 8), 24000); assert.equal(await addVoice(f, '../Sam Smith'), 'sam-smith'); assert.deepEqual(ownVoices(), ['sam-smith']);
  const a = refKey(voiceRef('host', 'sam-smith', none)); await writeWav(f, tone(300, 9), 24000); await addVoice(f, 'sam smith'); assert.notEqual(refKey(voiceRef('host', 'sam-smith', none)), a);
  assert.equal(voiceRef('host', '../../etc/passwd', none), null);
  const p = project(); assert.equal(takeHash(p, p.scenes[0], 'kokoro'), takeHash(p, p.scenes[0], 'kokoro')); assert.notEqual(takeHash(p, p.scenes[0], 'chatterbox'), takeHash(p, p.scenes[0], 'kokoro'));
});
test('changing speed keeps the pitch', async () => {
  const x = Float32Array.from({ length: SR * 2 }, (_, i) => Math.sin((i / SR) * 220 * 2 * Math.PI) * 0.4), y = await stretch(x, 1.25), hz = (v: Float32Array) => { let n = 0; for (let i = 1; i < v.length; i++) if (v[i - 1] < 0 && v[i] >= 0) n++; return n / (v.length / SR); };
  assert.ok(Math.abs(y.length / x.length - 0.8) < 0.03); assert.ok(Math.abs(hz(y) - 220) < 6);
});

test('approval needs every rule in PUBLISHING.md, and remembers what was confirmed', async () => {
  const { parseRules, publishingRules } = await import('../src/core/publishing'), { aiLabel, approve, contentKey, videoFile } = await import('../src/render'), { config } = await import('../src/core/config');
  config.renders = path.join(tmp, 'renders');
  assert.deepEqual(parseRules('# A\n- [ ] **One.** x\n  more\n\n- plain\n## B\n- [x] **One.** y\r\n- [ ] no title'), [{ id: 'one', group: 'A', title: 'One.', text: 'x more' }, { id: 'one-2', group: 'B', title: 'One.', text: 'y' }, { id: 'no-title', group: 'B', title: 'no title', text: '' }]);
  const rules = publishingRules(), all = rules.map((r) => r.id); assert.ok(rules.length >= 16); assert.ok(['Metadata', 'Watermark', 'Voice', 'Fair use', 'Digital'].every((w) => rules.some((r) => r.title.includes(w))));
  const p = Project.parse({ ...project(), id: 'approve' }), f = videoFile(p, 'final'); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, 'video'); fs.writeFileSync(f.replace('.mp4', '.key'), contentKey(p));
  assert.throws(() => approve(p, []), /every publishing rule/); assert.throws(() => approve(p, all.slice(1)), /Metadata scan/); assert.notEqual(p.status, 'approved');
  assert.ok(fs.existsSync(approve(p, all))); assert.equal(p.approval?.rules.length, rules.length); assert.match(aiLabel(p), /AI-generated/);
});
