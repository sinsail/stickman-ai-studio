/** Checks done by code, not by Claude: does the quoted sentence really stand in the document or on the page it is credited to? */
import dns from 'node:dns/promises';
import net from 'node:net';
import type { Source } from '../research';

const plain = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/(\d)[,\u202f\u00a0](?=\d{3})/g, '$1').replace(/[^\p{L}\p{N}%$.]+/gu, ' ').replace(/\.(?!\d)/g, ' ').replace(/\s+/g, ' ').trim();
/** True when the text contains the quote. Small slips in copying are forgiven, a different number never is. */
export function hasQuote(text: string, quote: string): boolean {
  const hay = ` ${plain(text)} `, parts = quote.split(/\[?(?:\.\.\.|…)\]?/).map(plain).filter(Boolean);
  if (!parts.length || parts.join(' ').split(' ').length < 4) return false;
  return parts.every((q) => {
    if (hay.includes(` ${q} `)) return true;
    const w = q.split(' '), N = 4; if (w.length < 8) return false;
    let hit = 0; const total = w.length - N + 1;
    for (let i = 0; i < total; i++) { const g = w.slice(i, i + N); if (hay.includes(` ${g.join(' ')} `)) hit++; else if (g.some((x) => /\d/.test(x) || /^(not|no|never|without)$/.test(x))) return false; }
    return hit / total >= 0.7;
  });
}

const privateHosts = new net.BlockList();
for (const [a, n] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.168.0.0', 16], ['224.0.0.0', 3]] as const) privateHosts.addSubnet(a, n);
for (const [a, n] of [['::', 127], ['fc00::', 7], ['fe80::', 10]] as const) privateHosts.addSubnet(a, n, 'ipv6');
const isPrivate = (ip: string) => privateHosts.check(ip, net.isIPv6(ip) ? 'ipv6' : 'ipv4');
export const webLink = (u?: string) => { try { const x = new URL(u ?? ''); return /^https?:$/.test(x.protocol) ? x.href : undefined; } catch { return undefined; } };
/** The address was suggested by a language model, so it must be a public web page, never something on this computer or network. */
export async function isPublic(u: string): Promise<boolean> {
  const x = webLink(u); if (!x) return false;
  const { hostname, port } = new URL(x), h = hostname.replace(/^\[|\]$/g, '');
  if (port || /(^|\.)(localhost|local|internal|lan|home|arpa)$/i.test(h)) return false;
  if (net.isIP(h)) return !isPrivate(h);
  if (!h.includes('.')) return false;
  // Behind a proxy names may not resolve here. The proxy looks them up then.
  return dns.lookup(h, { all: true }).then((all) => !all.some((a) => isPrivate(a.address)), () => true);
}

export type Page = { text: string } | { gone: true } | { closed: true };
async function open(url: string): Promise<Page> {
  let u = url;
  for (let hop = 0; hop < 6; hop++) {
    if (!(await isPublic(u))) return { closed: true };
    const r = await fetch(u, { redirect: 'manual', headers: { 'user-agent': 'Mozilla/5.0 (compatible; StickmanStudio/1.0)', accept: 'text/html,application/pdf,text/plain;q=0.9,*/*;q=0.5' }, signal: AbortSignal.timeout(20_000) }).catch(() => null);
    if (!r) return { closed: true };
    const to = r.headers.get('location');
    if (r.status >= 300 && r.status < 400 && to) { u = new URL(to, u).href; continue; }
    if (r.status === 404 || r.status === 410) return { gone: true };
    if (!r.ok || Number(r.headers.get('content-length') ?? 0) > 25e6) return { closed: true };
    const { textOf } = await import('../research');
    return textOf(Buffer.from(await r.arrayBuffer()), r.headers.get('content-type') ?? '').then((text) => (text.length > 200 ? { text } : { closed: true as const }), () => ({ closed: true as const }));
  }
  return { closed: true };
}
/** Opens each page once per job. */
export class Library {
  private pages = new Map<string, Promise<Page>>();
  constructor(private docs: Source[] = [], private load: (url: string) => Promise<Page> = open) {}
  page(url: string) { const u = url.split('#')[0]; if (!this.pages.has(u)) this.pages.set(u, this.load(u)); return this.pages.get(u)!; }
  /** found: the quote is there. missing: the page or document was read and it is not. gone: no such page. closed: the page could not be read by the studio. */
  async look(quote: string | undefined, url: string | undefined): Promise<'found' | 'missing' | 'gone' | 'closed' | 'none'> {
    if (quote && this.docs.some((d) => hasQuote(d.text, quote))) return 'found';
    const u = webLink(url); if (!u || this.docs.some((d) => d.url === url)) return this.docs.length ? 'missing' : 'none';
    const p = await this.page(u); if ('gone' in p) return 'gone'; if ('closed' in p) return 'closed';
    return quote && hasQuote(p.text, quote) ? 'found' : 'missing';
  }
}
