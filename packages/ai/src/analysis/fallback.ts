// Backup for Gemini: when a model is out of quota or unreachable, the next one
// answers. A wrong request is not retried: every model would refuse it.
import { setTimeout as sleep } from "node:timers/promises";

const UNAVAILABLE = /quota|HTTP (404|429|5\d\d)|timeout|timed out|fetch failed/i;

export async function withFallback<T>(
  models: string[],
  call: (model: string) => Promise<T>,
  opts: { pauseMs?: number; signal?: AbortSignal } = {},
): Promise<T> {
  const list = [...new Set(models)];
  // A second round after a pause covers the per-minute limit of the free tier.
  const rounds = opts.pauseMs ? 2 : 1;
  let last: unknown;
  for (let round = 0; round < rounds; round++) {
    if (round > 0) await sleep(opts.pauseMs, undefined, { signal: opts.signal });
    for (const model of list) {
      try {
        return await call(model);
      } catch (err) {
        if (opts.signal?.aborted || !UNAVAILABLE.test(`${(err as Error).name} ${(err as Error).message}`)) throw err;
        console.warn(`gemini ${model} unavailable: ${(err as Error).message.slice(0, 120)}`);
        last = err;
      }
    }
  }
  throw last;
}
