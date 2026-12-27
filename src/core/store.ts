/** Project files, snapshots and undo. Every change is a new numbered snapshot; nothing is ever overwritten in history. */
import { moveFile } from './platform';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { config } from './config';
import { Project } from './schema';

export const hash = (v: unknown) =>
  crypto
    .createHash('sha1')
    .update(typeof v === 'string' ? v : JSON.stringify(v))
    .digest('hex')
    .slice(0, 14);
const ID = /^[a-z0-9][a-z0-9-]{0,80}$/;
export const projectDir = (id: string, ...rest: string[]) => {
  if (!ID.test(id)) throw new Error(`Bad project id "${id}"`);
  return path.join(config.projects, id, ...rest);
};
const readJson = (f: string) => JSON.parse(fs.readFileSync(f, 'utf8'));
export const writeJson = (f: string, v: unknown) => {
  fs.mkdirSync(path.dirname(f), { recursive: true });
  const tmp = `${f}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(v, null, 2));
  moveFile(tmp, f);
};

export function newId(title: string) {
  const base =
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48)
      .replace(/-+$/, '') || 'video';
  let id = base;
  for (let n = 2; fs.existsSync(path.join(config.projects, id)); n++) id = `${base}-${n}`;
  return id;
}

interface HistoryIndex {
  cursor: number;
  entries: { version: number; at: string; note: string; from?: number }[];
}
const indexFile = (id: string) => projectDir(id, 'history', 'index.json');
const snapFile = (id: string, v: number) => projectDir(id, 'history', `v${String(v).padStart(4, '0')}.json`);
export const history = (id: string): HistoryIndex =>
  fs.existsSync(indexFile(id)) ? readJson(indexFile(id)) : { cursor: 0, entries: [] };

export function loadProject(id: string): Project {
  const f = projectDir(id, 'project.json');
  if (!fs.existsSync(f)) throw new Error(`No project "${id}". Run "npm run projects" to list them.`);
  return Project.parse(readJson(f));
}
/** Save without a history entry: derived data such as voice takes and status. */
export function saveProject(project: Project) {
  project.updatedAt = new Date().toISOString();
  writeJson(projectDir(project.id, 'project.json'), project);
  fs.writeFileSync(path.join(config.projects, '.current'), project.id);
}
/** Save and record an undoable version. A new edit after an undo starts from there; later versions stay on disk. */
export function commitProject(project: Project, note: string) {
  saveProject(project);
  const h = history(project.id);
  const version = (h.entries.at(-1)?.version ?? 0) + 1;
  writeJson(snapFile(project.id, version), project);
  h.entries.push({ version, at: new Date().toISOString(), note, from: h.cursor });
  h.cursor = version;
  writeJson(indexFile(project.id), h);
  return version;
}
function applyVersion(id: string, version: number) {
  const h = history(id);
  if (!h.entries.some((e) => e.version === version)) throw new Error(`Version ${version} does not exist.`);
  const current = loadProject(id);
  const project = Project.parse(readJson(snapFile(id, version)));
  project.voices = { ...current.voices, ...project.voices };
  project.status = 'draft';
  saveProject(project);
  h.cursor = version;
  writeJson(indexFile(id), h);
  return project;
}
/** Versions form a tree: each one remembers what it was made from, so undo always returns to what you were looking at. */
const parentOf = (h: HistoryIndex, v: number) => {
  const i = h.entries.findIndex((e) => e.version === v);
  return i < 0 ? 0 : (h.entries[i].from ?? h.entries[i - 1]?.version ?? 0);
};
export function undo(id: string) {
  const h = history(id),
    parent = parentOf(h, h.cursor);
  if (!parent) throw new Error('Nothing to undo: this is the original version.');
  return { project: applyVersion(id, parent), undone: h.entries.find((e) => e.version === h.cursor)! };
}
export function redo(id: string) {
  const h = history(id),
    next = [...h.entries].reverse().find((e) => parentOf(h, e.version) === h.cursor);
  if (!next) throw new Error('Nothing to redo.');
  return { project: applyVersion(id, next.version), redone: next };
}
export const restore = (id: string, version: number) => applyVersion(id, version);

export function renameProject(id: string, title: string) {
  const p = loadProject(id),
    name = title.replace(/\s+/g, ' ').trim().slice(0, 120);
  if (!name) throw new Error('Give the video a title.');
  // Picking a suggested title puts the old one back among the suggestions.
  if (p.script.altTitles.includes(name))
    p.script.altTitles = p.script.altTitles.map((t) => (t === name ? p.script.title : t));
  p.script.title = name;
  commitProject(p, 'New title');
  return p;
}
/** A separate project with its own history, starting from what you see now. */
export function copyProject(id: string): Project {
  const p = loadProject(id),
    title = `${p.script.title} (copy)`,
    to = newId(title);
  fs.mkdirSync(projectDir(to), { recursive: true });
  for (const part of [
    'audio',
    'clips',
    'thumbnails',
    'research.json',
    'script.json',
    'music.mp3',
    'music.wav',
    'music.m4a',
    'music.ogg',
  ])
    if (fs.existsSync(projectDir(id, part)))
      fs.cpSync(projectDir(id, part), projectDir(to, part), {
        recursive: true,
        filter: (f) => !/[\\/]mix-[^\\/]*$/.test(f),
      });
  const now = new Date().toISOString(),
    copy = Project.parse({ ...p, id: to, createdAt: now, status: 'draft', script: { ...p.script, title } });
  commitProject(copy, `Copied from "${p.script.title}"`);
  return copy;
}
const trash = () => path.join(config.projects, '.trash');
/** Deleting only moves a project to projects/.trash, so a mistake can be put right. */
export function trashProject(id: string) {
  loadProject(id);
  fs.mkdirSync(trash(), { recursive: true });
  const name = `${id}~${Date.now()}`;
  moveFile(projectDir(id), path.join(trash(), name));
  return name;
}
export function untrashProject(name: string) {
  const [id] = name.split('~'),
    from = path.join(trash(), name);
  if (!/^[a-z0-9-]+~\d+$/.test(name) || !fs.existsSync(from))
    throw new Error('That project is no longer in the trash.');
  if (fs.existsSync(projectDir(id))) throw new Error('Another project has taken that name.');
  moveFile(from, projectDir(id));
  return id;
}

export function listProjects() {
  if (!fs.existsSync(config.projects)) return [];
  return fs
    .readdirSync(config.projects)
    .filter((d) => fs.existsSync(path.join(config.projects, d, 'project.json')))
    .map((d) => {
      try {
        return loadProject(d);
      } catch {
        return null;
      }
    })
    .filter((x): x is Project => x !== null)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}
export function currentProjectId(explicit?: string) {
  if (explicit) return explicit;
  const f = path.join(config.projects, '.current');
  if (fs.existsSync(f)) {
    const id = fs.readFileSync(f, 'utf8').trim();
    if (id && fs.existsSync(projectDir(id, 'project.json'))) return id;
  }
  const latest = listProjects()[0];
  if (!latest) throw new Error('No projects yet. Start with: npm run video -- --topic "How AI Actually Works"');
  return latest.id;
}
