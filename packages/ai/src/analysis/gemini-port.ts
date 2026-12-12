import type { z } from "zod";

/** The only thing analyzeClip needs from Gemini, so tests can use a fake. */
export interface GeminiPort {
  /** Model name; part of the cache key. */
  model: string;
  /** Send the clip and the prompt, return the raw model text (expected to be JSON matching `schema`). */
  generate(filePath: string, prompt: string, opts?: { signal?: AbortSignal; schema?: z.ZodType }): Promise<string>;
}
