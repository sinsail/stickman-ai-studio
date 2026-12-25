import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Player, Thumbnail, type PlayerRef } from '@remotion/player';
import { DIMENSIONS, type Project, type Settings } from '../../core/schema';
import { resolveVideo } from '../../animation-engine/resolve';
import { VideoComposition } from '../../remotion/Root';
import './app.css';

interface Status { brain: 'anthropic' | 'claude-code' | 'offline'; model: string; elevenlabs: boolean; kokoro: boolean; chatterbox: string | null; ownVoices: string[]; align: boolean; voices: string[]; sample: boolean }
interface Row { id: string; title: string; format: string; status: string }
interface Job { id: number; label: string; projectId?: string; state: 'running' | 'done' | 'failed'; log: { stage: string; message: string; percent?: number; level?: string }[]; message?: string; changed?: string[] }
interface Media { url: string; current: boolean; mb: number }
interface Claim { n: number; id: string; claim: string; verdict: string; why: string; url?: string; source?: string; evidence: string; accepted: boolean }
interface Facts { stale: string[]; claims: Claim[]; open: Claim[]; supported: number }
interface Rule { id: string; group: string; title: string; text: string }
interface View { project: Project; rules: Rule[]; facts: Facts | null; history: { cursor: number; entries: { version: number; at: string; note: string }[] }; preview: Media | null; final: Media | null; qc: { ok: boolean; checks: { name: string; status: string; detail: string }[] } | null; thumbs: string[]; exported: boolean; canRedo: boolean }
async function api<T = unknown>(url: string, body?: unknown, method = body === undefined ? 'GET' : 'POST'): Promise<T> {
  const r = await fetch(url, body instanceof FormData ? { method: 'POST', body } : { method, ...(body !== undefined && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) });
  const j = await r.json(); if (!r.ok) throw new Error(j.error ?? 'Something went wrong.'); return j;
}
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

const Seg: React.FC<{ value: string; options: [string, string][]; onChange: (v: string) => void; label: string }> = ({ value, options, onChange, label }) => <div><span style={{ fontWeight: 600, fontSize: 14 }}>{label}</span><div className="seg" role="group" aria-label={label}>{options.map(([k, n]) => <button type="button" key={k} aria-pressed={k === value} onClick={() => onChange(k)}>{n}</button>)}</div></div>;

const cap = (v: string) => v[0].toUpperCase() + v.slice(1);
const VoiceOptions: React.FC<{ status: Status }> = ({ status }) => <>{status.chatterbox && status.ownVoices.length > 0 && <optgroup label="Your voices">{status.ownVoices.map((v) => <option key={v} value={v}>{cap(v)}</option>)}</optgroup>}{status.kokoro && <optgroup label="Studio voices">{status.voices.map((v) => <option key={v} value={v}>{cap(v)}</option>)}</optgroup>}</>;
/** Which engine speaks when nothing is chosen. The same order as the studio uses. */
const usual = (s: Status) => (s.elevenlabs ? 'elevenlabs' : s.chatterbox ? 'chatterbox' : s.kokoro ? 'kokoro' : 'silent');
const Engines: React.FC<{ status: Status }> = ({ status }) => <><option value="auto">Automatic</option>{status.elevenlabs && <option value="elevenlabs">ElevenLabs</option>}{status.chatterbox && <option value="chatterbox">Chatterbox</option>}{status.kokoro && <option value="kokoro">Kokoro (fast)</option>}</>;
const AddVoice: React.FC<{ added: (id: string) => void; fail: (e: Error) => void }> = ({ added, fail }) => {
  const [name, setName] = useState(''), [ok, setOk] = useState(false), [file, setFile] = useState<File | null>(null), [busy, setBusy] = useState(false), [msg, setMsg] = useState('');
  const save = () => { const d = new FormData(); d.append('name', name); d.append('allowed', ok ? 'yes' : ''); d.append('file', file!); setBusy(true); setMsg(''); api<{ id: string }>('/api/voices', d).then((r) => { setMsg(`Added. Choose ${cap(r.id)} as the narrator.`); added(r.id); }).catch(fail).finally(() => setBusy(false)); };
  return <details className="addvoice"><summary>Copy a real voice</summary><div className="set"><label>Recording of one person, 10 to 15 seconds<input type="file" accept="audio/*,.m4a" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></label><label>Name<input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="Sam" /></label><label className="check"><input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} />This is my voice, or I have permission to use it</label><button type="button" disabled={busy || !ok || !file || !name.trim()} onClick={save}>{busy ? 'Adding' : 'Add voice'}</button>{msg && <p className="note" role="status">{msg}</p>}</div></details>;
};
/** Ticks belong to one exact final file: a new render starts the list again. */
const Approve: React.FC<{ v: View; busy: boolean; blocked: boolean; run: (path: string, body?: unknown) => void }> = ({ v, busy, blocked, run }) => {
  const key = `rules:${v.project.id}`, file = v.final!.url, [on, setOn] = useState<string[]>(() => { try { const x = JSON.parse(localStorage.getItem(key) ?? ''); return x.file === file ? x.on : []; } catch { return []; } });
  const [open, setOpen] = useState(on.length > 0);
  const flip = (id: string) => { const n = on.includes(id) ? on.filter((x) => x !== id) : [...on, id]; setOn(n); try { localStorage.setItem(key, JSON.stringify({ file, on: n })); } catch { /* private window */ } };
  const done = v.rules.filter((r) => on.includes(r.id)).length, ready = done === v.rules.length, groups = [...new Set(v.rules.map((r) => r.group))];
  if (v.project.status === 'approved') return <p className="note">Approved{v.project.approval ? ` on ${new Date(v.project.approval.at).toLocaleDateString()}, ${v.project.approval.rules.length} rules confirmed` : ''}. Saved in the renders folder. Nothing is ever published for you.</p>;
  return <details className="rules" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}><summary>Before you approve: {done} of {v.rules.length} rules confirmed</summary>
    <p className="note">Tick a rule when it is true for this video, or does not apply.</p>
    {groups.map((g) => <fieldset key={g}><legend>{g}</legend>{v.rules.filter((r) => r.group === g).map((r) => <label key={r.id} className="check"><input type="checkbox" checked={on.includes(r.id)} disabled={busy} onChange={() => flip(r.id)} /><span><b>{r.title}</b> {r.text}</span></label>)}</fieldset>)}
    <button className="go" disabled={busy || blocked || !ready} onClick={() => run('/approve', { rules: on })}>Approve</button>
    <p className="note">{blocked ? 'Fix the failed quality checks first.' : 'Approving copies the video to the renders folder. Nothing is ever published for you.'}</p></details>;
};
const PROOF: Record<string, string> = { quoted: 'quote confirmed', cited: 'the studio could not open this page', unmatched: 'quote not found word for word' };
const VERDICT: Record<string, string> = { supported: 'Supported', wrong: 'Wrong', misleading: 'Misleading', unverified: 'Not verified', analogy: 'Analogy' };
const ClaimText: React.FC<{ c: Claim }> = ({ c }) => <><b className={`v ${c.accepted ? 'ok' : c.verdict}`}>{VERDICT[c.verdict]}{c.accepted ? ', accepted by you' : ''}</b> {c.claim}{c.verdict !== 'supported' && c.verdict !== 'analogy' && c.why ? ` ${c.why}` : ''}{c.url ? <> <a href={c.url} target="_blank" rel="noreferrer noopener">{new URL(c.url).hostname.replace(/^www\./, '')}</a></> : c.source ? ` ${c.source}` : ''}{PROOF[c.evidence] ? <span className="note"> ({PROOF[c.evidence]})</span> : null}</>;
const FactsBox: React.FC<{ v: View; busy: boolean; offline: boolean; run: (path: string, body?: unknown) => void; jump: (k: number) => void }> = ({ v, busy, offline, run, jump }) => {
  const f = v.facts, p = v.project, at = (id: string) => p.scenes.findIndex((s) => s.id === id), name = (id: string) => (at(id) < 0 ? cap(id) : `Scene ${at(id) + 1}`), fixed = p.factCheck?.fixed ?? [];
  return <div className="box"><h2>Fact-check</h2>
    {!f ? <p className="note">These facts have not been checked yet.</p> : <p>{f.claims.length} claims checked, {f.supported} supported by a source{f.open.length ? <>, <b>{f.open.length} to look at</b></> : ''}.</p>}
    {f && f.stale.length > 0 && <p className="note">Changed since the check: {f.stale.map(name).join(', ')}.</p>}
    {f && f.open.length > 0 && <ul className="facts">{f.open.map((c) => <li key={c.n}>{at(c.id) >= 0 ? <button className="link" onClick={() => jump(at(c.id))}>{name(c.id)}</button> : <span className="note">{name(c.id)}</span>}<p><ClaimText c={c} /></p><button className="link" disabled={busy} onClick={() => run(`/facts/${c.n}/accept`)}>I checked this, it is fine</button></li>)}</ul>}
    {fixed.length > 0 && <details><summary>{fixed.length} correction{fixed.length === 1 ? '' : 's'} made</summary><ul className="facts">{fixed.map((x, k) => <li key={k}><span className="note">{name(x.id)}</span><p><del>{x.before}</del></p><p>{x.after}</p></li>)}</ul></details>}
    <div className="acts" style={{ marginTop: 10 }}>{f && (f.open.length > 0 || f.stale.length > 0) && <button className="go" disabled={busy || offline} onClick={() => run('/facts', { fix: true })}>{f.open.length ? 'Correct the script' : 'Check the changes'}</button>}<button disabled={busy || offline} onClick={() => run('/facts', { fix: false })}>{f ? 'Check everything again' : 'Check the facts'}</button></div>
  </div>;
};
const NewVideo: React.FC<{ status: Status; busy: boolean; onSample: () => void; fail: (e: Error) => void; refresh: () => void }> = ({ status, busy, onSample, fail, refresh }) => {
  const [f, set] = useState({ topic: '', url: '', format: 'short', duration: '60', audience: '', tone: '', complexity: 'simple', style: 'classic', narrator: '', provider: 'auto', factCheck: 'fix' }), files = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState(0), up = (k: string) => (e: { target: { value: string } }) => set((s) => ({ ...s, [k]: e.target.value })), offline = status.brain === 'offline';
  const go = (e: React.FormEvent) => { e.preventDefault(); const d = new FormData(); Object.entries(f).forEach(([k, v]) => d.append(k, v)); for (const x of files.current?.files ?? []) d.append('files', x); api('/api/create', d).catch(fail); };
  const lengths: [string, string][] = f.format === 'short' ? [['30', '30 seconds'], ['60', '60 seconds']] : [['60', '1 minute'], ['180', '3 minutes'], ['300', '5 minutes'], ['600', '10 minutes'], ['900', '15 minutes'], ['1200', '20 minutes']];
  return <form className="new" onSubmit={go}>
    <h1>What should the stickmen explain?</h1>
    <textarea className="topic" aria-label="Topic" value={f.topic} onChange={up('topic')} placeholder="Explain how ChatGPT actually works." autoFocus />
    <div className="row"><label>Article link (optional)<input type="url" value={f.url} onChange={up('url')} placeholder="https://" /></label><label>Source files (optional)<input ref={files} type="file" multiple accept=".pdf,.docx,.md,.txt,.html" onChange={(e) => setPicked(e.target.files?.length ?? 0)} /></label></div>
    <div className="row"><Seg label="Format" value={f.format} options={[['short', 'Short, vertical'], ['long', 'Widescreen']]} onChange={(v) => set((s) => ({ ...s, format: v, duration: v === 'short' ? '60' : '180' }))} /><label>Length<select value={f.duration} onChange={up('duration')}>{lengths.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label></div>
    <div className="row"><label>Look<select value={f.style} onChange={up('style')}><option value="classic">Classic white</option><option value="notebook">Notebook paper</option><option value="pastel">Soft pastel</option><option value="bold">Bold yellow</option></select></label>
      <label>Voice engine<select value={f.provider} onChange={(e) => set((s) => ({ ...s, provider: e.target.value, narrator: '' }))}><Engines status={status} /></select></label><label>Narrator{(f.provider === 'auto' ? usual(status) : f.provider) === 'elevenlabs' ? <input value={f.narrator} onChange={up('narrator')} placeholder="ElevenLabs voice id, or leave empty" /> : <select value={f.narrator} onChange={up('narrator')}><option value="">Default</option><VoiceOptions status={status} /></select>}</label>
      <label>Depth<select value={f.complexity} onChange={up('complexity')}><option value="simple">Simple</option><option value="medium">Medium</option><option value="deep">Deep</option></select></label></div>
    <div className="row"><label>Audience<input value={f.audience} onChange={up('audience')} placeholder="curious beginners" /></label><label>Tone<input value={f.tone} onChange={up('tone')} placeholder="funny, warm, a little dramatic" /></label><label>Facts<select value={f.factCheck} onChange={up('factCheck')}><option value="fix">Check and correct</option><option value="report">Check, I decide</option><option value="off">Do not check</option></select></label></div>
    {status.chatterbox && <AddVoice added={(id) => { refresh(); set((s) => ({ ...s, narrator: id, provider: usual(status) === 'chatterbox' ? 'auto' : 'chatterbox' })); }} fail={fail} />}
    <div className="acts"><button className="go" disabled={busy || (!f.topic.trim() && !f.url && !picked) || (offline && !f.url && !picked)}>Make the video</button>{status.sample && <button type="button" onClick={onSample}>Open the sample video</button>}</div>
    {offline && <p className="note">Claude is not connected, so only rough drafts from a source are possible. Set ANTHROPIC_API_KEY or install Claude Code, then restart.</p>}
    {usual(status) === 'silent' && <p className="note">No voice is installed, so videos will be silent. Run <code>npm run setup</code> or set ELEVENLABS_API_KEY.</p>}
  </form>;
};

const IDEAS = ['Make the opening hook more dramatic', 'Make the background simpler', 'Increase the subtitle size', 'Add a funny reaction after the second explanation', 'Make the entire video more engaging'];
const Studio: React.FC<{ v: View; status: Status; busy: boolean; changed: string[]; reload: () => void; refresh: () => void; fail: (e: Error) => void }> = ({ v, status, busy, changed, reload, refresh, fail }) => {
  const p = v.project, tl = useMemo(() => resolveVideo(p), [p]), dim = DIMENSIONS[p.settings.format], tall = dim.height > dim.width, player = useRef<PlayerRef>(null), strip = useRef<HTMLDivElement>(null);
  const [sel, setSel] = useState(0), [cmd, setCmd] = useState(''), [note, setNote] = useState(''), base = `/api/projects/${p.id}`, i = Math.min(sel, p.scenes.length - 1), s = p.scenes[i];
  const soundKey = useMemo(() => JSON.stringify([p.scenes, p.settings, Object.values(p.voices).map((x) => x.hash)]).split('').reduce((h, c) => ((h * 31 + c.charCodeAt(0)) | 0), 7), [p]);
  const props = useMemo(() => ({ project: { scenes: p.scenes, settings: p.settings, voices: p.voices }, audio: Object.values(p.voices).length === p.scenes.length ? `${base}/sound?v=${soundKey}` : undefined }), [p, base, soundKey]);
  const run = (path: string, body: unknown = {}) => api(base + path, body).then(reload).catch(fail);
  useEffect(() => { const q = player.current; if (!q) return; const f = ({ detail }: { detail: { frame: number } }) => { let k = 0; while (k + 1 < tl.starts.length && tl.starts[k + 1] <= detail.frame) k++; if (q.isPlaying()) setSel(k); }; q.addEventListener('frameupdate', f); return () => q.removeEventListener('frameupdate', f); }, [tl]);
  useEffect(() => { if (changed.length) { const k = p.scenes.findIndex((x) => x.id === changed[0]); if (k >= 0) { setSel(k); player.current?.seekTo(tl.starts[k] + 12); } } }, [changed]);
  const jump = (k: number) => { setSel(k); player.current?.seekTo(tl.starts[k] + 12); };
  const set = (patch: object) => run('/settings', patch), st = p.settings, ownVoice = Object.values(p.voices).some((x) => x.provider === 'recording');
  const h = tall ? 132 : 90, w = Math.round((h * dim.width) / dim.height), failed = v.qc && !v.qc.ok;
  return <div className="studio"><main>
    <div className="head"><div><h1>{p.script.title}</h1><p>{clock(tl.seconds)} · {p.scenes.length} scenes · {tall ? 'vertical Short' : 'widescreen'} · {p.status}</p></div></div>
    <div className="stage"><Player ref={player} component={VideoComposition} inputProps={props} durationInFrames={tl.frames} fps={st.fps} compositionWidth={dim.width} compositionHeight={dim.height} controls clickToPlay style={tall ? { height: 'min(68vh, 720px)' } : { width: '100%' }} acknowledgeRemotionLicense /></div>
    <div className="strip" ref={strip}>{p.scenes.map((x, k) => <button key={x.id} className={`sc${changed.includes(x.id) ? ' new' : ''}`} aria-pressed={k === i} aria-label={`Scene ${k + 1}, ${x.purpose}`} onClick={() => jump(k)}><Thumbnail component={VideoComposition} inputProps={{ project: props.project }} frameToDisplay={Math.round(tl.starts[k] + tl.scenes[k].frames * 0.62)} durationInFrames={tl.frames} fps={st.fps} compositionWidth={dim.width} compositionHeight={dim.height} style={{ height: h, width: w }} /><span>{k + 1}<em>{clock(tl.starts[k] / st.fps)}</em></span></button>)}</div>
    <section className="detail"><div><h2>Scene {i + 1}: {s.purpose}</h2>{s.lines.map((l, k) => <p key={k} className="line"><b>{l.speaker}</b> {l.text}</p>)}<p className="note">{s.visual}</p>{v.facts && !v.facts.stale.includes(s.id) ? v.facts.claims.filter((c) => c.id === s.id).map((c) => <p key={c.n} className="fact"><ClaimText c={c} /></p>) : s.claims.map((c, k) => <p key={k} className="fact">{c.kind === 'verified' ? 'From a source' : c.kind === 'analogy' ? 'Analogy' : 'General knowledge'}: {c.text}{c.source ? ` (${c.source})` : ''}</p>)}</div>
      <form onSubmit={(e) => { e.preventDefault(); run(`/scenes/${s.id}`, { instruction: note }).then(() => setNote('')); }}><label>Change only this scene<textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Use a kitchen instead, and have the robot burn the toast" /></label><div className="acts" style={{ marginTop: 9 }}><button disabled={busy || status.brain === 'offline'}>{note.trim() ? 'Apply to this scene' : 'Try a different version'}</button></div></form></section>
  </main><aside>
    <form className="box" onSubmit={(e) => { e.preventDefault(); run('/edit', { text: cmd }).then(() => setCmd('')); }}><h2>Tell the studio what to change</h2><textarea aria-label="Edit request" value={cmd} onChange={(e) => setCmd(e.target.value)} placeholder="Replace scene 4 with a better visual analogy" /><div className="acts" style={{ marginTop: 9 }}><button className="go" disabled={busy || !cmd.trim()}>Make the change</button><button type="button" disabled={busy || v.history.entries[0]?.version === v.history.cursor} onClick={() => run('/undo')}>Undo</button><button type="button" disabled={busy || !v.canRedo} onClick={() => run('/redo')}>Redo</button></div><div className="ideas">{IDEAS.map((x) => <button type="button" className="link" key={x} onClick={() => setCmd(x)}>{x}</button>)}</div></form>
    <div className="box"><h2>Finish</h2><div className="acts" style={{ marginTop: 0 }}><button className={v.final?.current ? '' : 'go'} disabled={busy} onClick={() => run('/render', { quality: 'final' })}>Render final video</button><button disabled={busy} onClick={() => run('/render', { quality: 'preview' })}>Quick preview file</button></div>
      {v.final && <p>{v.final.current ? <a href={`${v.final.url}&download=1`}>Download final MP4 ({v.final.mb} MB)</a> : <span className="note">The last render is out of date. <a href={`${v.final.url}&download=1`}>Download it anyway</a></span>}</p>}{v.preview && <p className="note"><a href={v.preview.url} target="_blank">Open preview file</a>{v.preview.current ? '' : ' (out of date)'}</p>}
      {v.final?.current && <Approve key={v.final.url} v={v} busy={busy} blocked={Boolean(failed)} run={run} />}
      <p className="note" style={{ marginBottom: 0 }}><a href={`${base}/file/script.md`} target="_blank">Script</a>{v.final || v.preview ? <> · <a href={`${base}/file/subtitles.srt?download=1`}>Subtitles (SRT)</a></> : null}</p></div>
    <FactsBox v={v} busy={busy} offline={status.brain === 'offline'} run={run} jump={jump} />
    {v.qc && <div className="box"><h2>Quality check</h2><ul className="qc">{v.qc.checks.map((c) => <li key={c.name} className={c.status}><b>{c.name}</b><small>{c.detail}</small></li>)}</ul></div>}
    <SettingsBox refresh={refresh} fail={fail} st={st} busy={busy} status={status} set={set} own={ownVoice} upload={(f) => { const d = new FormData(); d.append('file', f); api(`${base}/recording`, d).catch(fail); }} clear={() => { api(`${base}/recording`, {}, 'DELETE').catch(fail); }} />
    <div className="box"><h2>Thumbnails</h2><div className="thumbs">{v.thumbs.map((t) => <a key={t} href={`${t}&download=1`} title="Download"><img src={t} alt="Thumbnail concept" /></a>)}</div><div className="acts" style={{ marginTop: 10 }}><button disabled={busy} onClick={() => run('/thumbnails', { fresh: v.thumbs.length > 0 })}>{v.thumbs.length ? 'Three new ideas' : 'Draw three thumbnails'}</button></div></div>
    <div className="box"><h2>Versions</h2><ul className="hist">{[...v.history.entries].reverse().map((e) => <li key={e.version} className={e.version === v.history.cursor ? 'on' : ''}><span>{e.note}</span>{e.version !== v.history.cursor && <button className="link" disabled={busy} onClick={() => run(`/restore/${e.version}`)}>Restore</button>}</li>)}</ul></div>
  </aside></div>;
};
const Slide: React.FC<{ label: string; value: number; min: number; max: number; step: number; busy: boolean; save: (n: number) => void }> = ({ label, value, min, max, step, busy, save }) => { const [x, set] = useState(value); useEffect(() => set(value), [value]); const commit = () => { if (x !== value) save(x); }; return <label>{label}<input type="range" min={min} max={max} step={step} value={x} disabled={busy} onChange={(e) => set(Number(e.target.value))} onPointerUp={commit} onKeyUp={commit} /></label>; };
const SettingsBox: React.FC<{ st: Settings; busy: boolean; status: Status; set: (p: object) => void; own: boolean; upload: (f: File) => void; clear: () => void; refresh: () => void; fail: (e: Error) => void }> = ({ st, busy, status, set, own, upload, clear, refresh, fail }) => <div className="box"><h2>Look and sound</h2><div className="set">
  <div className="two"><label>Look<select value={st.style} disabled={busy} onChange={(e) => set({ style: e.target.value })}><option value="classic">Classic white</option><option value="notebook">Notebook</option><option value="pastel">Pastel</option><option value="bold">Bold yellow</option></select></label><label>Backgrounds<select value={st.backgroundDetail} disabled={busy} onChange={(e) => set({ backgroundDetail: e.target.value })}><option value="full">Detailed</option><option value="simple">Simple</option><option value="none">None</option></select></label></div>
  <label>Voice engine<select value={st.voice.provider} disabled={busy} onChange={(e) => set({ voice: { provider: e.target.value, narrator: '' } })}><Engines status={status} />{st.voice.provider === 'silent' && <option value="silent">No voice</option>}</select></label>
  {['chatterbox', 'kokoro'].includes(st.voice.provider === 'auto' ? usual(status) : st.voice.provider) && <label>Narrator<select value={st.voice.narrator} disabled={busy} onChange={(e) => set({ voice: { narrator: e.target.value } })}><option value="">Default</option><VoiceOptions status={status} /></select></label>}
  <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" style={{ margin: 0 }} checked={st.subtitles.show} disabled={busy} onChange={(e) => set({ subtitles: { show: e.target.checked } })} />Show subtitles</label>
  <Slide label="Subtitle size" value={st.subtitles.scale} min={0.6} max={2} step={0.1} busy={busy} save={(n) => set({ subtitles: { scale: n } })} /><Slide label="Animation speed" value={st.tempo} min={0.6} max={1.8} step={0.1} busy={busy} save={(n) => set({ tempo: n })} /><Slide label="Expressiveness" value={st.expressiveness} min={0.5} max={1.8} step={0.1} busy={busy} save={(n) => set({ expressiveness: n })} />
  <div className="two"><Slide label="Music" value={st.audio.music} min={0} max={1} step={0.05} busy={busy} save={(n) => set({ audio: { music: n } })} /><Slide label="Sound effects" value={st.audio.sfx} min={0} max={1.5} step={0.1} busy={busy} save={(n) => set({ audio: { sfx: n } })} /></div>
  {status.chatterbox && <AddVoice added={refresh} fail={fail} />}
  {status.align && <label>Narrate the whole script yourself<input type="file" accept="audio/*,.m4a" disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); }} /></label>}{own && <button disabled={busy} onClick={clear}>Back to the generated voice</button>}
</div></div>;

const App: React.FC = () => {
  const [status, setStatus] = useState<Status | null>(null), [rows, setRows] = useState<Row[]>([]), [id, setId] = useState(() => location.hash.slice(1)), [view, setView] = useState<View | null>(null), [job, setJob] = useState<Job | null>(null), [err, setErr] = useState(''), [hidden, hide] = useState(0), [changed, setChanged] = useState<string[]>([]);
  const open = useCallback((x: string) => { location.hash = x; setId(x); setView(null); setChanged([]); }, []), fail = useCallback((e: Error) => setErr(e.message), []);
  const reload = useCallback(() => { setErr(''); api<Row[]>('/api/projects').then(setRows).catch(fail); if (id) api<View>(`/api/projects/${id}`).then(setView).catch(() => open('')); }, [id]);
  const refresh = useCallback(() => { api<Status>('/api/status').then(setStatus).catch(fail); }, []);
  useEffect(refresh, []);
  useEffect(reload, [reload]);
  const latest = useRef({ id, reload, open }); latest.current = { id, reload, open };
  useEffect(() => { const es = new EventSource('/api/events'); let was: string | undefined; es.onmessage = (m) => { const j: Job | null = JSON.parse(m.data); setJob(j); if (j && was === 'running' && j.state !== 'running') { if (j.state === 'done' && j.projectId && j.projectId !== latest.current.id) latest.current.open(j.projectId); else latest.current.reload(); setChanged(j.changed ?? []); } was = j?.state; }; return () => es.close(); }, []);
  if (!status) return <p style={{ padding: 30 }}>{err || 'Opening the studio…'}</p>;
  const busy = job?.state === 'running', last = job?.log.at(-1), show = job && job.id !== hidden;
  return <>
    <header className="top"><b>Stickman AI Studio</b><select aria-label="Project" value={id} onChange={(e) => open(e.target.value)}><option value="">New video</option>{rows.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}</select>{id && <button onClick={() => open('')}>New video</button>}<span className="sp" /><small>{status.brain === 'offline' ? 'Claude not connected' : status.brain === 'anthropic' ? `Writing with ${status.model}` : 'Writing with Claude Code'} · {status.elevenlabs ? 'ElevenLabs voice' : status.chatterbox ? 'Chatterbox voice' : status.kokoro ? 'local voice' : 'no voice'}</small></header>
    {show && <div className={`job ${job.state}`} role="status"><b>{busy ? job.label : job.state === 'failed' ? 'That did not work' : 'Done'}</b><span>{busy ? last?.message : job.message ?? job.label}</span>{busy && last?.percent !== undefined && <span className="bar"><i style={{ width: `${last.percent * 100}%` }} /></span>}{!busy && <button onClick={() => hide(job.id)}>Dismiss</button>}</div>}
    {err && <div className="job failed" role="alert"><span>{err}</span><button onClick={() => setErr('')}>Dismiss</button></div>}
    {id ? view ? <Studio key={view.project.id} v={view} status={status} busy={busy} changed={changed} reload={reload} refresh={refresh} fail={fail} /> : <p style={{ padding: 30 }}>Loading…</p>
      : <>{!(busy && !job.projectId) && <NewVideo status={status} busy={busy} fail={fail} refresh={refresh} onSample={() => api<{ id: string }>('/api/sample', {}).then((r) => { reload(); open(r.id); }).catch(fail)} />}{busy && !job.projectId && <div className="log"><h1 style={{ marginTop: 34 }}>Making your video</h1><ol>{job.log.map((l, k) => <li key={k} className={l.level}>{l.message}</li>)}</ol><p className="note">You can close this page. The studio keeps working.</p></div>}</>}
  </>;
};
createRoot(document.getElementById('root')!).render(<App />);
