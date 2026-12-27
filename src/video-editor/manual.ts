/** Hands-on edits that need no AI: changing words, and moving, copying or deleting scenes. */
import { EMOTIONS, type Emotion } from '../core/catalog';
import type { Project, Scene } from '../core/schema';
import { commitProject } from '../core/store';
import { estimateWords, resolveCue } from '../animation-engine/cues';

export interface LineEdit {
  speaker: string;
  text: string;
  emotion?: string;
}
/** Every place in a scene that waits for a spoken word. */
function mapCues(scene: Scene, change: (cue: string) => string) {
  for (const a of scene.timeline) a.at = change(a.at);
  for (const x of scene.sfx) x.at = change(x.at);
  for (const t of scene.texts) t.at = change(t.at);
  for (const p of scene.props) if (p.enter) p.enter = change(p.enter);
  for (const c of scene.characters) c.enterAt = change(c.enterAt);
  for (const d of scene.diagrams) {
    d.enter = change(d.enter);
    for (const i of d.items) if (i.at) i.at = change(i.at);
  }
}
/** Change the words of a scene. Animation tied to a phrase that is gone keeps its place in the scene instead. */
export function withLines(before: Scene, edits: LineEdit[]): Scene {
  const scene = structuredClone(before),
    allowed = new Set(['narrator', ...scene.lines.map((l) => l.speaker), ...scene.characters.map((c) => c.id)]);
  scene.lines = edits
    .map((e, i) => {
      // A line keeps its own pause and highlight when a line above it is removed.
      const old = before.lines.find((l) => l.text === e.text && l.speaker === e.speaker) ?? before.lines[i];
      return {
        speaker: allowed.has(e.speaker) ? e.speaker : 'narrator',
        text: e.text.replace(/\s+/g, ' ').trim(),
        emotion: (EMOTIONS as readonly string[]).includes(e.emotion ?? '')
          ? (e.emotion as Emotion)
          : (old?.emotion ?? 'neutral'),
        pause: old?.pause ?? 0,
        ...(old?.punch ? { punch: old.punch } : {}),
      };
    })
    .filter((l) => l.text);
  if (!scene.lines.length) throw new Error('A scene needs at least one line. Delete the scene to remove it.');
  const was = estimateWords(before.lines),
    now = estimateWords(scene.lines);
  mapCues(scene, (cue) => {
    if (resolveCue(cue, now.words, now.duration) !== null) return cue;
    const old = resolveCue(cue, was.words, was.duration);
    return `${Math.round(100 * Math.min(0.97, (old ?? 0) / was.duration))}%`;
  });
  return scene;
}

const find = (p: Project, id: string) => {
  const i = p.scenes.findIndex((s) => s.id === id);
  if (i < 0) throw new Error(`No scene "${id}".`);
  return i;
};
const save = (p: Project, note: string) => {
  p.status = 'draft';
  commitProject(p, note);
  return p;
};
/** Changes the project but does not save it, because the new words have to be spoken first. */
export function editLines(p: Project, id: string, lines: LineEdit[]) {
  const i = find(p, id);
  p.scenes[i] = withLines(p.scenes[i], lines);
  p.status = 'draft';
  return `New words in scene ${i + 1}`;
}
/** The same words, spoken again. The number is random, so a reading that was undone does not come back. Voices that read a line the same way every time cannot do this. */
export function sayAgain(p: Project, id: string) {
  const i = find(p, id);
  p.scenes[i] = { ...p.scenes[i], take: 1 + Math.floor(Math.random() * 1e6) };
  delete p.voices[id];
  p.status = 'draft';
  return `Said scene ${i + 1} differently`;
}
export function moveScene(p: Project, id: string, to: number) {
  const from = find(p, id),
    target = Math.max(0, Math.min(p.scenes.length - 1, to));
  if (target === from) return p;
  p.scenes.splice(target, 0, ...p.scenes.splice(from, 1));
  return save(p, `Moved scene ${from + 1} to ${target + 1}`);
}
export function deleteScene(p: Project, id: string) {
  const i = find(p, id);
  if (p.scenes.length === 1) throw new Error('A video needs at least one scene.');
  p.scenes.splice(i, 1);
  return save(p, `Deleted scene ${i + 1}`);
}
export function copyScene(p: Project, id: string) {
  const i = find(p, id),
    next = Math.max(...p.scenes.map((s) => Number(s.id.replace(/\D/g, '')) || 0)) + 1;
  p.scenes.splice(i + 1, 0, { ...structuredClone(p.scenes[i]), id: `s${String(next).padStart(2, '0')}` });
  return save(p, `Copied scene ${i + 1}`);
}
