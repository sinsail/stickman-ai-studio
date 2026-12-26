/** What the current job carries with it: a way to stop it, and where to keep Claude's replies so it can be resumed. */
import { AsyncLocalStorage } from 'node:async_hooks';

export class Cancelled extends Error {
  constructor() {
    super('Stopped.');
    this.name = 'Cancelled';
  }
}
interface JobContext {
  signal?: AbortSignal;
  /** Folder that holds finished replies. A resumed job reads them instead of asking again. */
  replies?: string;
}
const storage = new AsyncLocalStorage<JobContext>();

export const jobContext = (): JobContext => storage.getStore() ?? {};
export const withJob = <T>(context: JobContext, work: () => Promise<T>): Promise<T> =>
  storage.run({ ...jobContext(), ...context }, work);
/** Call between steps of long work. */
export function checkCancelled() {
  if (jobContext().signal?.aborted) throw new Cancelled();
}
