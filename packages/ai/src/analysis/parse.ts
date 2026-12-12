import { CriterionResult, Roles, Safety, Segment, type Analysis, type Quality, type Quest } from "@truegc/contracts";
import { z } from "zod";
import { computeScore } from "./score";

/** The shape we ask Gemini for (sent as the response schema). */
export const GeminiResponse = z.object({
  safety: Safety,
  criteria: z.array(CriterionResult),
  roles: Roles,
  bestSegment: Segment,
  summary: z.string(),
});

// What we accept back is looser: models send null for optional fields and
// numbers as strings. null must stay null for numbers (never coerced to 0).
const num = z.preprocess((v) => (typeof v === "string" && v.trim() !== "" ? Number(v) : v), z.number());
const text = z.string().nullish().transform((v) => v ?? "");

/** What the model returned, normalised. The model never sees quality or submission ids. */
export const GeminiOutput = z.object({
  safety: z.object({ rejected: z.boolean(), brandSafe: z.boolean(), reason: text }),
  criteria: z.array(
    z.object({
      id: z.string(),
      passed: z.boolean(),
      confidence: num.nullish().transform((v) => v ?? 0),
      evidenceSec: num.nullish().transform((v) => v ?? null),
      reason: text,
    }),
  ),
  roles: z.object({ hook: num, content: num, cta: num }),
  bestSegment: z.object({ startSec: num, endSec: num }),
  summary: z.string(),
});
export type GeminiOutput = z.infer<typeof GeminiOutput>;

function parseJson<T>(text: string, schema: z.ZodType<T>): T {
  const stripped = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  let raw: unknown;
  try {
    raw = JSON.parse(stripped);
  } catch {
    throw new Error("invalid Gemini output: not JSON");
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(`invalid Gemini output: ${parsed.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`);
  }
  return parsed.data;
}

/** What each agent is asked for (sent as the response schema). */
export const SafetyResponse = GeminiResponse.pick({ safety: true });
export const CriteriaResponse = GeminiResponse.omit({ safety: true });

const SafetyOutput = GeminiOutput.pick({ safety: true });
// safety is only present when Gemini blocked the clip (see gemini.ts).
const CriteriaOutput = GeminiOutput.partial({ safety: true });

/** Parse the model text. Accepts plain JSON or JSON inside a markdown fence. Throws "invalid Gemini output". */
export const parseGeminiJson = (text: string): GeminiOutput => parseJson(text, GeminiOutput);
export const parseSafetyJson = (text: string) => parseJson(text, SafetyOutput);
export const parseCriteriaJson = (text: string) => parseJson(text, CriteriaOutput);

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Number.isFinite(n) ? n : lo));
const unit = (n: number) => clamp(n, 0, 1);

/** Smallest segment we hand to the renderer; shorter than this is not usable as a clip. */
const MIN_SEGMENT_SEC = 1;

function fitSegment(seg: { startSec: number; endSec: number }, durationSec: number): { startSec: number; endSec: number } {
  let start = clamp(Math.min(seg.startSec, seg.endSec), 0, durationSec);
  let end = clamp(Math.max(seg.startSec, seg.endSec), 0, durationSec);
  if (end - start < Math.min(MIN_SEGMENT_SEC, durationSec)) {
    end = Math.min(durationSec, start + MIN_SEGMENT_SEC);
    start = Math.max(0, end - MIN_SEGMENT_SEC);
  }
  return { startSec: start, endSec: end };
}

/**
 * Turn the model output into a contract-valid Analysis: repairs small model
 * mistakes instead of failing the clip (clamping, evidence rule, criteria
 * matched to the quest by id, segment fitted inside the clip).
 */
export function toAnalysis(input: { submissionId: string; quest: Quest; quality: Quality; output: GeminiOutput }): Analysis {
  const { submissionId, quest, quality, output } = input;
  const duration = quality.durationSec;

  const criteria = quest.criteria.map((qc) => {
    const r = output.criteria.find((c) => c.id === qc.id);
    if (!r) return { id: qc.id, passed: false, confidence: 0, evidenceSec: null, reason: "not assessed by the model" };
    const confidence = unit(r.confidence);
    if (r.passed && (r.evidenceSec === null || !Number.isFinite(r.evidenceSec))) {
      return { id: qc.id, passed: false, confidence, evidenceSec: null, reason: `no evidence given (${r.reason})` };
    }
    return {
      id: qc.id,
      passed: r.passed,
      confidence,
      evidenceSec: r.passed ? clamp(r.evidenceSec as number, 0, duration) : null,
      reason: r.reason,
    };
  });

  const roles = { hook: unit(output.roles.hook), content: unit(output.roles.content), cta: unit(output.roles.cta) };
  const safety = {
    rejected: output.safety.rejected,
    brandSafe: output.safety.rejected ? false : output.safety.brandSafe,
    ...(output.safety.reason ? { reason: output.safety.reason } : {}),
  };

  const score = safety.rejected ? 0 : computeScore({ criteria, quality, roles });

  return {
    submissionId,
    quality,
    safety,
    criteria,
    roles,
    bestSegment: fitSegment(output.bestSegment, duration),
    summary: output.summary,
    score,
  };
}
