import { Cancelled, checkCancelled, jobContext } from '../core/job';

/** Ends with the job, or when the platform is silent for too long. */
export function signal(ms?: number): AbortSignal {
  const all = [jobContext().signal, ms ? AbortSignal.timeout(ms) : undefined].filter((s) => s !== undefined);
  return AbortSignal.any(all);
}
export async function sleep(ms: number) {
  checkCancelled();
  const stop = jobContext().signal;
  await new Promise<void>((done, fail) => {
    const t = setTimeout(done, ms);
    stop?.addEventListener('abort', () => (clearTimeout(t), fail(new Cancelled())), { once: true });
  });
}
