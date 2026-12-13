// Public API of packages/ai. Owned by Dev B. Signatures are the contract.
// Four agents. Safety, Criteria and Ranking call Gemini; the Editor calls
// Claude and only with ANTHROPIC_API_KEY (no other provider, no fallback).
// That is AI_MODE=real. Otherwise all are stubs with no network.

import { createHash } from "node:crypto";
import { MIN_CUT_SCORE } from "@truegc/contracts";
import { fileURLToPath } from "node:url";
import { createAnalyzer } from "./analysis/analyze";
import { fileCache } from "./analysis/cache";
import { DEFAULT_MODEL, createGeminiPort, type GeminiOptions } from "./analysis/gemini";
import { criteriaFromText } from "./analysis/criteria";
import { editTimeline } from "./editor/editor";
import { runEditorAgent, type AgentInput, type AgentResult, type AgentTools } from "./editor/agent";
import { eligibleByScore, rankWithModel } from "./analysis/rank";

export { QUALITY_THRESHOLDS, checkQuality } from "./quality/index";
import type {
  Analysis,
  Brand,
  Criterion,
  Quest,
  Timeline,
  TimelineClip,
} from "@truegc/contracts";

export { uploadedPicture, type Asset } from "./editor/site-assets";
export type { AgentClip, AgentInput, AgentResult, AgentTools, Still } from "./editor/agent";

/**
 * The Editor as an agent: it looks at the footage and reworks a drafted
 * timeline with its own tools. Claude with ANTHROPIC_API_KEY only; there is no
 * stub, so it throws unless AI_MODE=real and the key is set.
 */
export async function editCreatively(input: AgentInput, tools: AgentTools = {}): Promise<AgentResult> {
  if (process.env.AI_MODE !== "real") throw new Error("the editor agent needs AI_MODE=real");
  return runEditorAgent(input, {
    ...tools,
    apiKey: process.env.ANTHROPIC_API_KEY ?? "",
    model: process.env.ANTHROPIC_MODEL || undefined,
  });
}

/** Organiser free text -> criteria. AI_MODE=real: one Gemini call, stub if it fails. */
export async function questToCriteria(text: string): Promise<Criterion[]> {
  if (process.env.AI_MODE === "real") {
    try {
      return await criteriaFromText(text, geminiOptions());
    } catch (err) {
      console.warn(`questToCriteria fell back to the stub: ${(err as Error).message}`);
    }
  }
  const short = text.trim().slice(0, 80) || "the quest";
  return [
    { id: "c1", type: "visual", description: `Shows ${short}` },
    { id: "c2", type: "action", description: "Attendee is visibly having fun" },
  ];
}

const BACKUP_MODEL = "gemini-flash-latest";

/** The cheap model judges (its free quota is large enough); the bigger one is the backup. */
function geminiOptions(): GeminiOptions {
  return {
    apiKey: process.env.GEMINI_API_KEY ?? "",
    model: process.env.GEMINI_MODEL || DEFAULT_MODEL,
    fallbackModel: process.env.GEMINI_FALLBACK_MODEL || BACKUP_MODEL,
    quotaPauseMs: 30_000,
  };
}

const CACHE_DIR = fileURLToPath(new URL("../.cache", import.meta.url));
let real: ReturnType<typeof createAnalyzer> | undefined;

/**
 * Score one clip. AI_MODE=real: ffmpeg quality gate + Gemini (model from
 * GEMINI_MODEL, answers cached per file). Anything else: stub.
 */
export async function analyzeClip(
  filePath: string,
  quest: Quest,
  submissionId: string,
  opts: { signal?: AbortSignal } = {},
): Promise<Analysis> {
  if (process.env.AI_MODE === "real") {
    real ??= createAnalyzer({
      gemini: createGeminiPort(geminiOptions()),
      cache: fileCache(CACHE_DIR),
    });
    return real(filePath, quest, submissionId, opts);
  }

  console.warn("AI_MODE is not real: returning a RANDOM placeholder analysis");
  // Stable pseudo-random value per file so scores differ between clips.
  const h = createHash("sha1").update(filePath).digest();
  const r = (i: number) => (h[i] ?? 0) / 255;
  // Placeholder clips stay above MIN_CUT_SCORE, so cuts work without a model.
  const score = Math.round(MIN_CUT_SCORE + r(0) * (100 - MIN_CUT_SCORE));

  return {
    submissionId,
    quality: {
      blackRatio: 0.02,
      blurScore: 0.1,
      loudnessLufs: -16,
      durationSec: 10,
      ok: true,
    },
    safety: { rejected: false, brandSafe: true },
    criteria: quest.criteria.map((c, i) => {
      const passed = r(i + 1) > 0.3;
      return {
        id: c.id,
        passed,
        confidence: Number((0.5 + r(i + 1) / 2).toFixed(2)),
        evidenceSec: passed ? 1 + i : null,
        reason: passed ? `stub: ${c.description}` : "stub: not seen",
      };
    }),
    roles: {
      hook: Number(r(10).toFixed(2)),
      content: Number(r(11).toFixed(2)),
      cta: Number(r(12).toFixed(2)),
    },
    bestSegment: { startSec: 0, endSec: 5 },
    summary: `Stub analysis of ${filePath.split(/[\\/]/).pop()}`,
    score,
  };
}

/**
 * Submission ids, best first. Drops rejected and not brand-safe clips.
 * AI_MODE=real: one Gemini call orders the top 10, score order if it fails.
 */
export async function rankClips(analyses: Analysis[], quest: Quest): Promise<string[]> {
  const eligible = eligibleByScore(analyses);
  if (process.env.AI_MODE === "real" && eligible.length > 1) {
    try {
      return await rankWithModel(eligible, quest, geminiOptions());
    } catch (err) {
      console.warn(`rankClips fell back to score order: ${(err as Error).message}`);
    }
  }
  return eligible.map((a) => a.submissionId);
}

/**
 * Editor agent: build the renderer input. `analyses` are already ranked (best
 * first). `clipUrls` maps submissionId -> playable url.
 * AI_MODE=real: Claude with ANTHROPIC_API_KEY, throws if it cannot run.
 * Stub (no model): top = hook, next 2 = content, last = cta.
 */
export async function buildTimeline(
  quest: Quest,
  analyses: Analysis[],
  brand: Brand,
  clipUrls: Record<string, string>,
  opts: { inOrder?: boolean } = {},
): Promise<Timeline> {
  if (process.env.AI_MODE === "real") {
    return editTimeline(
      { quest, analyses, brand, clipUrls },
      { apiKey: process.env.ANTHROPIC_API_KEY ?? "", model: process.env.ANTHROPIC_MODEL || undefined, inOrder: opts.inOrder },
    );
  }

  const picked = analyses.filter((a) => clipUrls[a.submissionId]).slice(0, 4);
  const roles: TimelineClip["role"][] =
    picked.length === 1
      ? ["hook"]
      : picked.map((_, i) =>
          i === 0 ? "hook" : i === picked.length - 1 ? "cta" : "content",
        );

  const clips: TimelineClip[] = picked.map((a, i) => ({
    submissionId: a.submissionId,
    url: clipUrls[a.submissionId]!,
    startSec: a.bestSegment.startSec,
    endSec: a.bestSegment.endSec,
    role: roles[i]!,
  }));

  return {
    questId: quest.id,
    template: "hook-content-cta",
    clips,
    captions: [{ text: quest.title, startSec: 0, endSec: 3 }],
    brand,
  };
}
