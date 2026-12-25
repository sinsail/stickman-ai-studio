/** The rules a person goes through before a video is approved. They are read from PUBLISHING.md, so editing that file changes the checklist. */
import fs from 'node:fs';
import { p as root } from './config';

export interface Rule { id: string; group: string; title: string; text: string }
/** Every "- [ ] **Title.** text" line is a rule. Indented lines below it belong to it. */
export function parseRules(md: string): Rule[] {
  const out: Rule[] = []; let group = '', open = false;
  for (const line of md.split(/\r?\n/)) {
    const h = line.match(/^#+\s+(.*)/), r = line.match(/^[-*]\s+\[[ xX]\]\s+(?:\*\*(.+?)\*\*)?\s*(.*)/);
    if (h) { group = h[1].trim(); open = false; }
    else if (r) {
      const title = (r[1] ?? r[2]).trim(), base = title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '') || 'rule';
      let id = base; for (let n = 2; out.some((x) => x.id === id); n++) id = `${base}-${n}`;
      out.push({ id, group, title, text: r[1] ? r[2].trim() : '' }); open = true;
    } else if (open && /^\s+\S/.test(line)) { const x = out.at(-1)!; x.text = `${x.text} ${line.trim()}`.trim(); }
    else open = false;
  }
  return out;
}
export function publishingRules(): Rule[] {
  const f = root('PUBLISHING.md');
  if (!fs.existsSync(f)) throw new Error('PUBLISHING.md is missing, so the publishing rules cannot be checked. Restore it with: git restore PUBLISHING.md');
  return parseRules(fs.readFileSync(f, 'utf8'));
}
export const missingRules = (ticked: string[], rules = publishingRules()) => rules.filter((r) => !ticked.includes(r.id));
