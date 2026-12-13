import { MIN_CUT_SCORE, type CriterionResult, type Quality, type Roles } from "@truegc/contracts";
import { SILENT_LUFS } from "../quality/loudness";

const MAX_FAILED = 20;
const OFF_TOPIC = 15;
const W_STEADY = 20;
const W_SHARP = 10;
const W_SOUND = 5;
const W_HOOK = 15;
const COVERED_PENALTY = 30;

const unit = (n: number) => Math.min(1, Math.max(0, n));

/**
 * Clip score 0..100. A clip that misses any criterion stays at 20 or less and
 * an off-topic one at 15, whatever its hook. A passing clip starts at
 * MIN_CUT_SCORE and earns the rest with a steady, sharp, audible, strong shot.
 */
export function computeScore(input: { criteria: CriterionResult[]; quality: Quality; roles: Roles; topic: number }): number {
  const { criteria, quality, roles, topic } = input;
  if (!quality.ok) return 0;

  const passed = criteria.filter((c) => c.passed).length;
  if (passed < criteria.length) return Math.round((MAX_FAILED * passed) / criteria.length);
  if (topic <= 1) return OFF_TOPIC;

  const steady = W_STEADY * (1 - unit(((quality.shakeScore ?? 0) - 3) / 7));
  const sharp = W_SHARP * (1 - unit((quality.blurScore - 9) / 5));
  const sound = quality.loudnessLufs <= SILENT_LUFS ? 0 : W_SOUND;
  const total = Math.min(100, Math.round(MIN_CUT_SCORE + steady + sharp + sound + W_HOOK * unit(roles.hook)));
  // A finger over the lens ranks the clip below clean ones without removing it.
  return quality.lensCovered ? Math.max(MIN_CUT_SCORE, total - COVERED_PENALTY) : total;
}
