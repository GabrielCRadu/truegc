import type { Quality } from "@truegc/contracts";
import { measureBlackRatio } from "./black";
import { measureBlurScore } from "./blur";
import { measureLoudness } from "./loudness";
import { probe } from "./probe";

/**
 * Lenient on purpose: only obvious garbage is rejected. Festival night shots
 * are dark on purpose, and muted or music-only clips are fine.
 * blurScore start value is a guess from synthetic clips (sharp ~5, very blurry
 * ~40): recalibrate on real fixtures/clips.
 */
export const QUALITY_THRESHOLDS = {
  minDurationSec: 2,
  maxBlackRatio: 0.85,
  maxBlurScore: 35,
} as const;

/** Quality gate for one clip. Throws if the file is not readable media. */
export async function checkQuality(filePath: string): Promise<Quality> {
  const info = await probe(filePath);

  const [blackRatio, blurScore, loudness] = await Promise.all([
    measureBlackRatio(filePath, info.durationSec),
    measureBlurScore(filePath),
    measureLoudness(filePath, info.hasAudio),
  ]);

  const problems: string[] = [];
  if (info.durationSec < QUALITY_THRESHOLDS.minDurationSec) {
    problems.push(`too short (${info.durationSec.toFixed(1)}s, minimum ${QUALITY_THRESHOLDS.minDurationSec}s)`);
  }
  if (blackRatio > QUALITY_THRESHOLDS.maxBlackRatio) {
    problems.push(`too dark (${Math.round(blackRatio * 100)}% black)`);
  }
  if (blurScore > QUALITY_THRESHOLDS.maxBlurScore) {
    problems.push(`too blurry (score ${blurScore.toFixed(0)})`);
  }

  const ok = problems.length === 0;
  // Silence never rejects; it is only noted so the UI and the AI step can use it.
  if (ok && loudness.silent) problems.push("no sound (flag only)");

  return {
    blackRatio,
    blurScore,
    loudnessLufs: loudness.loudnessLufs,
    durationSec: info.durationSec,
    ok,
    ...(problems.length > 0 ? { reason: problems.join("; ") } : {}),
  };
}
