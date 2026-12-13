import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import type { Analysis, Quality, Quest } from "@truegc/contracts";
import type { z } from "zod";
import { checkQuality as ffmpegQuality } from "../quality/check";
import { SILENT_LUFS } from "../quality/loudness";
import type { Transcript } from "../speech/match";
import { TRANSCRIBE_PROMPT, TranscriptResponse, parseTranscript } from "../speech/transcribe";
import type { AnswerCache } from "./cache";
import type { GeminiPort, GenerateOptions } from "./gemini-port";
import {
  CriteriaResponse,
  SafetyResponse,
  parseCriteriaJson,
  parseSafetyJson,
  toAnalysis,
  type GeminiOutput,
} from "./parse";
import { JUDGE_SYSTEM, buildCriteriaPrompt, buildSafetyPrompt } from "./prompt";

/** Frames per second for the judge: one a second misses too much of a 5 s clip. */
const JUDGE_FPS = 3;

export interface AnalyzerDeps {
  gemini: GeminiPort;
  cache: AnswerCache;
  checkQuality?: (filePath: string, opts?: { signal?: AbortSignal }) => Promise<Quality>;
}

async function cacheKey(filePath: string, model: string, prompt: string, extra: string): Promise<string> {
  const hash = createHash("sha256").update(`${model}\0${prompt}\0${extra}\0`);
  for await (const chunk of createReadStream(filePath)) hash.update(chunk as Buffer);
  return hash.digest("hex");
}

function tryParse<T>(parse: (text: string) => T, text: string): T | undefined {
  try {
    return parse(text);
  } catch {
    return undefined;
  }
}

/** Result for a clip that failed the quality gate: nobody looked at its content. */
function gateRejected(submissionId: string, quest: Quest, quality: Quality): Analysis {
  return {
    submissionId,
    quality,
    safety: { rejected: false, brandSafe: false, reason: "neverificat: clipul a picat controlul de calitate" },
    criteria: quest.criteria.map((c) => ({
      id: c.id,
      passed: false,
      confidence: 0,
      evidenceSec: null,
      reason: "neevaluat: clipul a picat controlul de calitate",
    })),
    roles: { hook: 0, content: 0, cta: 0 },
    bestSegment: { startSec: 0, endSec: quality.durationSec },
    summary: "Respins la controlul de calitate",
    score: 0,
  };
}

/** A clip the Safety agent rejected is never checked against the criteria. */
const REJECTED: Omit<GeminiOutput, "safety"> = {
  lensCovered: false,
  topic: { level: 0 },
  criteria: [],
  roles: { hook: 0, content: 0, cta: 0 },
  bestSegment: { startSec: 0, endSec: 0 },
  summary: "Respins la verificarea de siguranță",
};

/**
 * Quality gate -> Safety agent -> Criteria agent -> Analysis. Each agent is one
 * Gemini call, cached by file, prompt and model, and retried once when the
 * answer is invalid. Port errors are not retried here: they go to the job runner.
 */
export function createAnalyzer(deps: AnalyzerDeps) {
  const { gemini, cache, checkQuality = ffmpegQuality } = deps;

  async function ask<T>(
    filePath: string,
    prompt: string,
    schema: z.ZodType,
    parse: (text: string) => T,
    signal?: AbortSignal,
    extra: Pick<GenerateOptions, "system" | "fps"> = {},
  ): Promise<T> {
    const key = await cacheKey(filePath, gemini.model, prompt, JSON.stringify(extra));
    const cached = await cache.get(key);
    const hit = cached === undefined ? undefined : tryParse(parse, cached);
    if (hit) return hit;

    signal?.throwIfAborted();
    let text = await gemini.generate(filePath, prompt, { signal, schema, ...extra });
    let output = tryParse(parse, text);
    if (!output) {
      signal?.throwIfAborted();
      text = await gemini.generate(filePath, prompt, { signal, schema, ...extra });
      output = parse(text);
    }
    // A cache that cannot be written must not fail a scored clip.
    await cache.set(key, text).catch(() => {});
    return output;
  }

  return async function analyzeClip(
    filePath: string,
    quest: Quest,
    submissionId: string,
    opts: { signal?: AbortSignal } = {},
  ): Promise<Analysis> {
    const quality = await checkQuality(filePath, opts);
    if (!quality.ok) return gateRejected(submissionId, quest, quality);

    const { safety } = await ask(filePath, buildSafetyPrompt(quest), SafetyResponse, parseSafetyJson, opts.signal);
    let output: GeminiOutput = { ...REJECTED, safety };
    let transcript: Transcript | undefined;
    if (!safety.rejected) {
      // Only quests that ask for words pay for a transcript; silence needs no call.
      if (quest.criteria.some((c) => c.type === "phrase")) {
        transcript =
          quality.loudnessLufs <= SILENT_LUFS
            ? { segments: [] }
            : await ask(filePath, TRANSCRIBE_PROMPT, TranscriptResponse, parseTranscript, opts.signal);
      }
      const checked = await ask(filePath, buildCriteriaPrompt(quest), CriteriaResponse, parseCriteriaJson, opts.signal, {
        system: JUDGE_SYSTEM,
        fps: JUDGE_FPS,
      });
      output = { ...checked, safety: checked.safety?.rejected ? checked.safety : safety };
    }

    return toAnalysis({ submissionId, quest, quality, output, transcript });
  };
}
