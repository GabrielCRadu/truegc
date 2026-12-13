import type { z } from "zod";

export type GenerateOptions = {
  signal?: AbortSignal;
  schema?: z.ZodType;
  /** System instruction: the rules the answer must follow. */
  system?: string;
  /** Video frames sampled per second (Gemini default is 1). */
  fps?: number;
};

/** The only thing analyzeClip needs from Gemini, so tests can use a fake. */
export interface GeminiPort {
  /** Model name; part of the cache key. */
  model: string;
  /** Send the clip and the prompt, return the raw model text (expected to be JSON matching `schema`). */
  generate(filePath: string, prompt: string, opts?: GenerateOptions): Promise<string>;
}
