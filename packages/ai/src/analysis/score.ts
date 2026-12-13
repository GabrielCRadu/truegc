import { MIN_CUT_SCORE, type CriterionResult, type Quality, type Roles } from "@truegc/contracts";
import { SILENT_LUFS } from "../quality/loudness";

/** An incomplete clip: from the lowest score a video takes, up to this much more. */
const INCOMPLETE_BONUS = 30;
/** Words that were asked for and not said. */
const MAX_WITHOUT_WORDS = 55;
const OFF_TOPIC = 15;
const W_STEADY = 20;
const W_SHARP = 10;
const W_SOUND = 5;
const W_HOOK = 15;
const COVERED_PENALTY = 30;

const unit = (n: number) => Math.min(1, Math.max(0, n));

/**
 * Clip score 0..100. A clip about something else stays at 15. A clip on topic
 * is usable: it starts at MIN_CUT_SCORE, and everything it misses or does badly
 * lowers it. Only the quality gate and safety reject.
 */
export function computeScore(input: {
  criteria: CriterionResult[];
  quality: Quality;
  roles: Roles;
  topic: number;
  /** Share of the asked things that were seen or heard, 0..1. */
  done?: number;
  wordsMissed?: boolean;
}): number {
  const { criteria, quality, roles, topic, wordsMissed } = input;
  if (!quality.ok) return 0;
  if (topic <= 1) return OFF_TOPIC;

  const steady = W_STEADY * (1 - unit(((quality.shakeScore ?? 0) - 3) / 7));
  const sharp = W_SHARP * (1 - unit((quality.blurScore - 9) / 5));
  const sound = quality.loudnessLufs <= SILENT_LUFS ? 0 : W_SOUND;
  let total = Math.min(100, Math.round(MIN_CUT_SCORE + steady + sharp + sound + W_HOOK * unit(roles.hook)));
  // A finger over the lens ranks the clip below clean ones without removing it.
  if (quality.lensCovered) total = Math.max(MIN_CUT_SCORE, total - COVERED_PENALTY);

  const passed = criteria.filter((c) => c.passed).length;
  if (passed === criteria.length) return total;
  const done = unit(input.done ?? passed / criteria.length);
  total = Math.min(total, Math.round(MIN_CUT_SCORE + INCOMPLETE_BONUS * done));
  return wordsMissed ? Math.min(total, MAX_WITHOUT_WORDS) : total;
}
