import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import type { Analysis, Quality, Quest } from "@truegc/contracts";
import { checkQuality as ffmpegQuality } from "../quality/check";
import type { AnswerCache } from "./cache";
import type { GeminiPort } from "./gemini-port";
import { parseGeminiJson, toAnalysis, type GeminiOutput } from "./parse";
import { buildPrompt } from "./prompt";

export interface AnalyzerDeps {
  gemini: GeminiPort;
  cache: AnswerCache;
  checkQuality?: (filePath: string, opts?: { signal?: AbortSignal }) => Promise<Quality>;
}

async function cacheKey(filePath: string, model: string, prompt: string): Promise<string> {
  const hash = createHash("sha256").update(`${model}\0${prompt}\0`);
  for await (const chunk of createReadStream(filePath)) hash.update(chunk as Buffer);
  return hash.digest("hex");
}

function tryParse(text: string): GeminiOutput | undefined {
  try {
    return parseGeminiJson(text);
  } catch {
    return undefined;
  }
}

/** Result for a clip that failed the quality gate: nobody looked at its content. */
function gateRejected(submissionId: string, quest: Quest, quality: Quality): Analysis {
  return {
    submissionId,
    quality,
    safety: { rejected: false, brandSafe: false, reason: "not checked: failed quality check" },
    criteria: quest.criteria.map((c) => ({
      id: c.id,
      passed: false,
      confidence: 0,
      evidenceSec: null,
      reason: "not assessed: failed quality check",
    })),
    roles: { hook: 0, content: 0, cta: 0 },
    bestSegment: { startSec: 0, endSec: quality.durationSec },
    summary: `Rejected by quality check: ${quality.reason ?? "unusable clip"}`,
    score: 0,
  };
}

/**
 * Quality gate -> Gemini (cached by file, prompt and model) -> Analysis.
 * Retries once when the model answer is invalid. Port errors are not retried
 * here: they go to the job runner.
 */
export function createAnalyzer(deps: AnalyzerDeps) {
  const { gemini, cache, checkQuality = ffmpegQuality } = deps;

  return async function analyzeClip(
    filePath: string,
    quest: Quest,
    submissionId: string,
    opts: { signal?: AbortSignal } = {},
  ): Promise<Analysis> {
    const quality = await checkQuality(filePath, opts);
    if (!quality.ok) return gateRejected(submissionId, quest, quality);

    const prompt = buildPrompt(quest);
    const key = await cacheKey(filePath, gemini.model, prompt);
    const cached = await cache.get(key);
    let output = cached === undefined ? undefined : tryParse(cached);

    if (!output) {
      opts.signal?.throwIfAborted();
      let text = await gemini.generate(filePath, prompt, opts);
      output = tryParse(text);
      if (!output) {
        opts.signal?.throwIfAborted();
        text = await gemini.generate(filePath, prompt, opts);
        output = parseGeminiJson(text);
      }
      // A cache that cannot be written must not fail a scored clip.
      await cache.set(key, text).catch(() => {});
    }

    return toAnalysis({ submissionId, quest, quality, output });
  };
}
