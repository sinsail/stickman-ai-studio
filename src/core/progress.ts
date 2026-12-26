import { checkCancelled } from './job';
export interface Progress {
  stage: string;
  message: string;
  percent?: number;
  level?: 'info' | 'warn' | 'done';
}
export type Report = (p: Progress) => void;
export const silent: Report = () => {};
export async function pool<T, R>(items: T[], limit: number, fn: (item: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        checkCancelled();
        const i = next++;
        out[i] = await fn(items[i], i);
      }
    }),
  );
  return out;
}
