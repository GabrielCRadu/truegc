import type { Quality } from "@truegc/contracts";
import { measureVideo } from "./video";
import { FLOOR_LUFS, measureLoudness } from "./loudness";
import { probe } from "./probe";
import { measureShake } from "./shake";

/**
 * Lenient on purpose: only obvious garbage is rejected. Festival night shots
 * are dark on purpose, and muted or music-only clips are fine.
 * maxBlurScore measured on 1080x1920 phone footage: sharp ~7, gaussian sigma
 * 12 ~15-21, sigma 20 ~21-32.
 */
export const QUALITY_THRESHOLDS = {
  minDurationSec: 2,
  maxDurationSec: 60,
  maxBlackRatio: 0.85,
  maxBlurScore: 14,
  maxShakeScore: 10,
} as const;

/** Quality gate for one clip. Throws if the file is not readable media or on abort. */
export async function checkQuality(filePath: string, opts: { signal?: AbortSignal } = {}): Promise<Quality> {
  const info = await probe(filePath);

  // Too long is rejected without decoding: it would cost time and Gemini tokens.
  if (info.durationSec > QUALITY_THRESHOLDS.maxDurationSec) {
    return {
      blackRatio: 0,
      blurScore: 0,
      loudnessLufs: FLOOR_LUFS,
      durationSec: info.durationSec,
      ok: false,
      reason: `too long (${info.durationSec.toFixed(0)}s, maximum ${QUALITY_THRESHOLDS.maxDurationSec}s)`,
    };
  }

  // One failing ffmpeg kills the other one.
  const own = new AbortController();
  const signal = opts.signal ? AbortSignal.any([opts.signal, own.signal]) : own.signal;
  const run = { signal, timeoutMs: 60_000 + info.durationSec * 3_000 };

  const [video, loudness, shakeScore] = await Promise.all([
    measureVideo(filePath, info.durationSec, run),
    measureLoudness(filePath, info.hasAudio, run),
    measureShake(filePath, run),
  ]).catch((err: unknown) => {
    own.abort();
    throw err;
  });
  const { blackRatio, blurScore } = video;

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

  if (shakeScore > QUALITY_THRESHOLDS.maxShakeScore) {
    problems.push(`too shaky (score ${shakeScore.toFixed(0)})`);
  }

  const ok = problems.length === 0;
  // Silence never rejects; it is only noted so the UI and the AI step can use it.
  if (ok && loudness.silent) problems.push("no sound (flag only)");

  return {
    blackRatio,
    blurScore,
    shakeScore,
    loudnessLufs: loudness.loudnessLufs,
    durationSec: info.durationSec,
    ok,
    ...(problems.length > 0 ? { reason: problems.join("; ") } : {}),
  };
}
