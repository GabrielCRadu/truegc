import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

/** Stores raw model answers by key. */
export interface AnswerCache {
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string): Promise<void>;
}

export function memoryCache(): AnswerCache {
  const map = new Map<string, string>();
  return {
    get: async (key) => map.get(key),
    set: async (key, value) => void map.set(key, value),
  };
}

/** One file per key, so reruns in a new process are instant. */
export function fileCache(dir: string): AnswerCache {
  return {
    get: (key) => readFile(join(dir, `${key}.json`), "utf8").catch(() => undefined),
    async set(key, value) {
      await mkdir(dir, { recursive: true });
      await writeFile(join(dir, `${key}.json`), value);
    },
  };
}
