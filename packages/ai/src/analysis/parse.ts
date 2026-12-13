import { Roles, Safety, Segment, type Analysis, type Quality, type Quest } from "@truegc/contracts";
import { z } from "zod";
import { computeScore } from "./score";
import { expectedPhrase, findPhrase, type Transcript } from "../speech/match";

/** A criterion is split into the things it names; each one is judged alone. */
const Part = z.object({ part: z.string(), evidence: z.string(), atSec: z.number().nullable(), seen: z.boolean() });

/** The shape we ask Gemini for (sent as the response schema). Order matters: look first, judge later. */
export const GeminiResponse = z.object({
  safety: Safety,
  observations: z.array(z.object({ atSec: z.number(), what: z.string() })),
  lensCovered: z.boolean(),
  topic: z.object({ seen: z.string(), level: z.number() }),
  criteria: z.array(z.object({ id: z.string(), parts: z.array(Part), confidence: z.number() })),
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
  // Missing means not seen: a lazy answer can only lower a score.
  lensCovered: z.boolean().default(false),
  topic: z.object({ level: num }).default({ level: 0 }),
  criteria: z.array(
    z.object({
      id: z.string(),
      parts: z
        .array(z.object({ part: text, evidence: text, atSec: num.nullish().transform((v) => v ?? null), seen: z.boolean() }))
        .default([]),
      confidence: num.nullish().transform((v) => v ?? 0),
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

/** Below this the model is guessing, and a guess does not pass. */
const MIN_CONFIDENCE = 0.6;

/**
 * Turn the model output into a contract-valid Analysis. The model only reports
 * what it saw; passing is decided here: every part seen at a named second, and
 * for spoken words the transcript alone counts.
 */
export function toAnalysis(input: {
  submissionId: string;
  quest: Quest;
  quality: Quality;
  output: GeminiOutput;
  transcript?: Transcript;
}): Analysis {
  const { submissionId, quest, output, transcript } = input;
  // ffmpeg cannot tell a finger from the scene; the judge can. Badly filmed, not unusable.
  const quality = output.lensCovered
    ? { ...input.quality, lensCovered: true, reason: [input.quality.reason, "lens partly covered (flag only)"].filter(Boolean).join("; ") }
    : input.quality;
  const duration = quality.durationSec;
  const heard = transcript?.segments.map((s) => s.text.trim()).join(" ").trim() ?? "";

  const criteria = quest.criteria.map((qc) => {
    const phrase = qc.type === "phrase" ? expectedPhrase(quest, qc) : null;
    if (phrase && transcript) {
      const hit = findPhrase(transcript, phrase);
      const reason = heard ? `s-a auzit: „${heard}”` : "cuvintele cerute nu se aud";
      return { id: qc.id, passed: hit !== null, confidence: 1, evidenceSec: hit ? clamp(hit.startSec, 0, duration) : null, reason };
    }
    const r = output.criteria.find((c) => c.id === qc.id);
    if (!r || r.parts.length === 0) {
      return { id: qc.id, passed: false, confidence: 0, evidenceSec: null, reason: "neevaluat de model" };
    }
    const confidence = unit(r.confidence);
    const missing = r.parts.filter((x) => !x.seen || x.atSec === null);
    const passed = missing.length === 0 && confidence >= MIN_CONFIDENCE;
    return {
      id: qc.id,
      passed,
      confidence,
      evidenceSec: passed ? clamp(r.parts[0]!.atSec as number, 0, duration) : null,
      reason: missing.length
        ? `nu se vede: ${missing.map((x) => x.part).join(", ")}`
        : `${passed ? "se vede" : "nesigur"}: ${r.parts.map((x) => x.evidence).join("; ")}`,
    };
  });

  const roles = { hook: unit(output.roles.hook), content: unit(output.roles.content), cta: unit(output.roles.cta) };
  const safety = {
    rejected: output.safety.rejected,
    brandSafe: output.safety.rejected ? false : output.safety.brandSafe,
    ...(output.safety.reason ? { reason: output.safety.reason } : {}),
  };

  // A quest that only asks for words is about the person saying them.
  const spokenOnly = quest.criteria.length > 0 && quest.criteria.every((c) => c.type === "phrase");
  const level = clamp(output.topic.level, 0, 3);
  const topic = spokenOnly && criteria.every((c) => c.passed) ? Math.max(2, level) : level;

  // How much of what was asked is there: parts seen, and words heard or not.
  const shares = criteria.map((result, i) => {
    const parts = output.criteria.find((c) => c.id === result.id)?.parts ?? [];
    if (result.passed) return 1;
    if (quest.criteria[i]!.type === "phrase" || parts.length === 0) return 0;
    return parts.filter((x) => x.seen && x.atSec !== null).length / parts.length;
  });
  const done = shares.length ? shares.reduce((a, b) => a + b, 0) / shares.length : 1;
  const wordsMissed = criteria.some((result, i) => quest.criteria[i]!.type === "phrase" && !result.passed);

  const score = safety.rejected ? 0 : computeScore({ criteria, quality, roles, topic, done, wordsMissed });

  return {
    submissionId,
    quality,
    safety,
    criteria,
    roles,
    bestSegment: fitSegment(output.bestSegment, duration),
    summary: output.summary,
    score,
    topic,
    ...(transcript ? { transcript: heard } : {}),
  };
}
