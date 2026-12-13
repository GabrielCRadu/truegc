// Festival networks drop: try again, but gently. Waits double each time and are
// spread at random, so a crowd of phones does not hit the server together.
// No React Native imports here, so it can be tested on its own.

const BASE_MS = 1000;
const MAX_MS = 15_000;

export function delayFor(attempt: number, random: () => number = Math.random): number {
  const ceiling = Math.min(MAX_MS, BASE_MS * 2 ** attempt);
  return ceiling / 2 + (random() * ceiling) / 2;
}

/** No answer at all, or a server that is busy or briefly broken. A refusal is not transient. */
export function isTransient(error: unknown): boolean {
  const status = (error as { status?: number } | null)?.status;
  return status === undefined || status === 408 || status === 429 || status >= 500;
}

export type RetryOptions = {
  attempts?: number;
  sleep?: (ms: number) => Promise<unknown>;
  random?: () => number;
};

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Only for calls that are safe to repeat. */
export async function withRetry<T>(call: () => Promise<T>, options: RetryOptions = {}): Promise<T> {
  const { attempts = 3, sleep = wait, random = Math.random } = options;
  for (let i = 0; ; i++) {
    try {
      return await call();
    } catch (error) {
      if (i + 1 >= attempts || !isTransient(error)) throw error;
      await sleep(delayFor(i, random));
    }
  }
}
