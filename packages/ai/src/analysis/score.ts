import type { CriterionResult, Quality, Roles } from "@truegc/contracts";
import { QUALITY_THRESHOLDS } from "../quality/check";
import { SILENT_LUFS } from "../quality/loudness";

const W_CRITERIA = 60;
const W_QUALITY = 20;
const W_HOOK = 20;
/** Blur below this costs nothing; between this and the reject threshold it costs up to MAX_BLUR_PENALTY. */
const BLUR_FREE_BELOW = 15;
const MAX_BLUR_PENALTY = 10;
const SILENT_PENALTY = 5;

/**
 * Clip score 0..100 (integer): criteria passed 60, technical quality 20,
 * hook strength 20. A clip that failed the quality gate scores 0.
 * With no criteria on the quest the criteria part is a neutral half.
 */
export function computeScore(input: { criteria: CriterionResult[]; quality: Quality; roles: Roles }): number {
  const { criteria, quality, roles } = input;
  if (!quality.ok) return 0;

  const share = criteria.length === 0 ? 0.5 : criteria.filter((c) => c.passed).length / criteria.length;

  const blurRange = QUALITY_THRESHOLDS.maxBlurScore - BLUR_FREE_BELOW;
  const blurPenalty = Math.min(1, Math.max(0, (quality.blurScore - BLUR_FREE_BELOW) / blurRange)) * MAX_BLUR_PENALTY;
  const silentPenalty = quality.loudnessLufs <= SILENT_LUFS ? SILENT_PENALTY : 0;
  const qualityPoints = Math.max(0, W_QUALITY - blurPenalty - silentPenalty);

  const hook = Math.min(1, Math.max(0, roles.hook));
  const total = share * W_CRITERIA + qualityPoints + hook * W_HOOK;
  return Math.min(100, Math.max(0, Math.round(total)));
}
