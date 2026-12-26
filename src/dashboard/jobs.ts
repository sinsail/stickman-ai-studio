/** Runs one long job at a time and streams its progress to every open page. */
import type { Response } from 'express';
import { Cancelled, withJob } from '../core/job';
import type { Progress, Report } from '../core/progress';

export interface Job {
  id: number;
  label: string;
  projectId?: string;
  /** Progress shows in the bar at the top, so the page being filled in stays open. */
  inline?: boolean;
  state: 'running' | 'done' | 'failed' | 'stopped';
  startedAt: number;
  log: (Progress & { t: number })[];
  message?: string;
  changed?: string[];
}
type Outcome = Partial<Pick<Job, 'projectId' | 'message' | 'changed'>> | void;

export class Busy extends Error {}

export class JobRunner {
  current: Job | null = null;
  private controller: AbortController | null = null;
  private clients = new Set<Response>();
  private count = 0;

  get running() {
    return this.current?.state === 'running';
  }
  assertIdle() {
    if (this.running) throw new Busy(`Still working on: ${this.current!.label}. Wait for it to finish, or stop it.`);
  }
  start(label: string, projectId: string | undefined, work: (report: Report) => Promise<Outcome>, inline = false): Job {
    this.assertIdle();
    const job: Job = { id: ++this.count, label, projectId, state: 'running', startedAt: Date.now(), log: [], inline },
      controller = new AbortController();
    this.current = job;
    this.controller = controller;
    this.send();
    withJob({ signal: controller.signal }, () => work(this.reporter(job)))
      .then(
        (result) => {
          Object.assign(job, result ?? {});
          job.state = 'done';
        },
        (e: Error) => {
          const stopped = e instanceof Cancelled || controller.signal.aborted;
          job.state = stopped ? 'stopped' : 'failed';
          job.message = stopped ? 'Nothing you had before was changed.' : e.message;
          if (!stopped) console.error(e);
        },
      )
      .finally(() => this.send());
    return job;
  }
  stop() {
    if (this.running) this.controller?.abort();
  }
  subscribe(res: Response) {
    res.writeHead(200, {
      'content-type': 'text/event-stream',
      'cache-control': 'no-cache',
      connection: 'keep-alive',
    });
    this.clients.add(res);
    res.write(this.frame());
    const beat = setInterval(() => res.write(': \n\n'), 20_000);
    res.on('close', () => {
      clearInterval(beat);
      this.clients.delete(res);
    });
  }
  private frame = () => `data: ${JSON.stringify(this.current)}\n\n`;
  private pending: NodeJS.Timeout | null = null;
  private send() {
    if (this.pending) clearTimeout(this.pending);
    this.pending = null;
    for (const c of this.clients) c.write(this.frame());
  }
  /** Percentages of one step replace each other; everything else is a new line. */
  private reporter(job: Job): Report {
    return (p) => {
      const previous = job.log.at(-1),
        entry = { ...p, t: Date.now() },
        sameStep =
          previous?.stage === p.stage &&
          previous.percent !== undefined &&
          p.percent !== undefined &&
          !p.level &&
          !previous.level;
      if (sameStep) job.log[job.log.length - 1] = entry;
      else job.log.push(entry);
      // Bursts are grouped, and the newest line always gets sent.
      this.pending ??= setTimeout(() => this.send(), 100);
    };
  }
}
