/** One function, two ways to reach Claude: the Anthropic API, or Claude Code in headless mode. */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Anthropic from '@anthropic-ai/sdk';
import type { z } from 'zod';
import { config, hasAnthropicKey } from '../core/config';
import { Cancelled, checkCancelled, jobContext } from '../core/job';
import { findCommand, spawnArgs, stopTree } from '../core/platform';
import { hash } from '../core/store';

export type Brain = 'anthropic' | 'claude-code' | 'offline';
let cli: boolean | null = null;
/** Look again after a sign-in, an install or a new key. */
export function resetBrain() {
  cli = null;
  client = null;
}
const hasCli = () => {
  if (cli === null) {
    const [f, a, o] = spawnArgs(findCommand(config.llm.claudeBin), ['--version']);
    cli = spawnSync(f, a, { ...o, stdio: 'ignore' }).status === 0;
  }
  return cli;
};
export function brain(): Brain {
  const want = config.llm.provider;
  if (want === 'offline') return 'offline';
  if (want === 'anthropic' || (want === 'auto' && hasAnthropicKey())) return 'anthropic';
  if (hasCli()) return 'claude-code';
  if (want === 'claude-code') throw new Error('STUDIO_LLM=claude-code, but the "claude" command was not found.');
  return 'offline';
}
export interface Ask {
  system: string;
  prompt: string;
  web?: boolean;
  effort?: 'low' | 'medium' | 'high';
  onText?: (chars: number) => void;
}

let client: Anthropic | null = null;
async function viaApi(a: Ask): Promise<string> {
  client ??= new Anthropic();
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: 'user', content: a.prompt }];
  let text = '';
  for (let turn = 0; turn < 6; turn++) {
    const stream = client.beta.messages.stream(
      {
        model: config.llm.model,
        max_tokens: 64000,
        system: [{ type: 'text', text: a.system, cache_control: { type: 'ephemeral' } }],
        messages,
        output_config: { effort: a.effort ?? config.llm.effort },
        // A declined request is retried on a fallback model inside the same call.
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        ...(a.web
          ? {
              tools: [
                { type: 'web_search_20260318', name: 'web_search', max_uses: 6 },
                { type: 'web_fetch_20260318', name: 'web_fetch', max_uses: 4 },
              ],
            }
          : {}),
      } as Anthropic.Beta.MessageCreateParamsStreaming,
      { signal: jobContext().signal },
    );
    let n = 0;
    stream.on('text', (d) => {
      n += d.length;
      a.onText?.(n);
    });
    const m = await stream.finalMessage().catch((e: unknown) => {
      if (e instanceof Anthropic.APIUserAbortError) throw new Cancelled();
      if (e instanceof Anthropic.AuthenticationError)
        throw new Error('The Claude API rejected your credentials. Check ANTHROPIC_API_KEY.');
      if (e instanceof Anthropic.RateLimitError)
        throw new Error('The Claude API rate limit was reached. Wait a minute and try again.');
      if (e instanceof Anthropic.APIConnectionError)
        throw new Error('Could not reach the Claude API. Check your connection.');
      throw e;
    });
    text += m.content.map((b) => (b.type === 'text' ? b.text : '')).join('');
    if (m.stop_reason === 'pause_turn') {
      messages.push({ role: 'assistant', content: m.content as Anthropic.Beta.BetaContentBlockParam[] });
      continue;
    }
    if (m.stop_reason === 'refusal') throw new Error('Claude declined this request. Try rephrasing the topic.');
    if (m.stop_reason === 'max_tokens') throw new Error('The reply was cut off. Try a shorter duration.');
    return text;
  }
  throw new Error('Research did not finish.');
}
function viaCli(a: Ask): Promise<string> {
  const tools = a.web ? 'WebSearch,WebFetch' : '';
  // The instructions go in a file: they are longer than a Windows command line may be.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stickman-')),
    system = path.join(dir, 'system.txt');
  fs.writeFileSync(system, a.system);
  const args = [
    '-p',
    '--output-format',
    'json',
    '--system-prompt-file',
    system,
    '--tools',
    tools,
    '--strict-mcp-config',
    '--no-session-persistence',
    '--setting-sources',
    '',
    '--effort',
    a.effort ?? config.llm.effort,
  ];
  if (a.web) args.push('--allowedTools', tools);
  if (process.env.STUDIO_MODEL) args.push('--model', process.env.STUDIO_MODEL);
  const [file, argv, opts] = spawnArgs(findCommand(config.llm.claudeBin), args);
  const { signal } = jobContext();
  return new Promise<string>((res, rej) => {
    const c = spawn(file, argv, { ...opts, cwd: os.tmpdir(), stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '',
      err = '';
    const stop = () => {
      stopTree(c);
      rej(new Cancelled());
    };
    const timer = setTimeout(() => {
      stopTree(c);
      rej(new Error('Claude Code took longer than 15 minutes.'));
    }, 15 * 60_000);
    signal?.addEventListener('abort', stop, { once: true });
    c.stdout.on('data', (d) => (out += d));
    c.stderr.on('data', (d) => (err += d));
    c.on('error', rej);
    c.stdin.on('error', () => {}); // reported by "close"
    c.on('close', (code) => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', stop);
      let reply: { is_error?: boolean; result?: string; subtype?: string };
      try {
        reply = JSON.parse(out);
      } catch {
        return rej(new Error(`Claude Code exited with ${code}: ${(err || out).slice(0, 400)}`));
      }
      if (reply.is_error) rej(new Error(`Claude Code: ${reply.result ?? reply.subtype}`));
      else res(String(reply.result));
    });
    c.stdin.end(a.prompt);
  }).finally(() => fs.rmSync(dir, { recursive: true, force: true }));
}
const replyFile = (a: Ask) => {
  const { replies } = jobContext();
  return replies && path.join(replies, `${hash([a.system, a.prompt, a.web ?? false, a.effort ?? ''])}.txt`);
};
/** Ask Claude. Inside a resumable job, an answer that already arrived is read back instead of being asked for again. */
export async function ask(a: Ask): Promise<string> {
  checkCancelled();
  const file = replyFile(a);
  if (file && fs.existsSync(file)) return fs.readFileSync(file, 'utf8');
  const reply = await (brain() === 'anthropic' ? viaApi(a) : viaCli(a));
  if (file) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(`${file}.tmp`, reply);
    fs.renameSync(`${file}.tmp`, file);
  }
  return reply;
}
/** Claude answered, but not with anything that fits, even after being shown the mistakes. */
export class UnusableReply extends Error {}

/** Pull the JSON value out of a reply that may carry a code fence or a sentence around it. */
export function extractJson(s: string): unknown {
  const starts = [s.indexOf('{'), s.indexOf('[')].filter((i) => i >= 0);
  if (!starts.length) throw new Error('no JSON in the reply');
  const from = Math.min(...starts);
  let depth = 0,
    str = false,
    esc = false;
  for (let i = from; i < s.length; i++) {
    const c = s[i];
    if (str) {
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') str = false;
      continue;
    }
    if (c === '"') str = true;
    else if (c === '{' || c === '[') depth++;
    else if ((c === '}' || c === ']') && --depth === 0) return JSON.parse(s.slice(from, i + 1));
  }
  throw new Error('the JSON was cut off');
}
/** Ask for JSON, validate it, and hand mistakes back to be fixed. `check` adds rules a schema cannot express. */
export async function askJson<S extends z.ZodTypeAny>(
  schema: S,
  a: Ask,
  check?: (v: z.infer<S>) => string[],
): Promise<z.infer<S>> {
  let prompt = `${a.prompt}\n\nReply with one JSON object and nothing else.`,
    fallback: z.infer<S> | undefined,
    last = '';
  const asked: Ask[] = [];
  for (let i = 0; i < 3; i++) {
    const q = { ...a, prompt, web: a.web && i === 0 };
    asked.push(q);
    const reply = await ask(q);
    let problems: string[] = [];
    try {
      const r = schema.safeParse(extractJson(reply));
      if (r.success) {
        problems = check?.(r.data) ?? [];
        if (!problems.length) return r.data;
        fallback = r.data;
        if (i >= 1) return r.data;
      } else problems = r.error.issues.slice(0, 12).map((e) => `${e.path.join('.')}: ${e.message}`);
    } catch (e) {
      problems = [`Invalid JSON: ${(e as Error).message}`];
    }
    last = problems.join('; ');
    prompt = `${a.prompt}\n\nYour previous reply was:\n<previous>\n${reply}\n</previous>\n\nFix these problems and send the full corrected JSON object, nothing else:\n- ${problems.join('\n- ')}`;
  }
  if (fallback) return fallback;
  // Kept answers would fail in the same way each time the video is resumed.
  for (const q of asked) {
    const file = replyFile(q);
    if (file) fs.rmSync(file, { force: true });
  }
  throw new UnusableReply(`Claude's reply could not be used: ${last}`);
}
