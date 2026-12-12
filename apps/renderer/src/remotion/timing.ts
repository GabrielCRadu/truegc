import type { Timeline } from "@truegc/contracts";

// Pure timing helpers shared by the composition and the Node side.

export const COMPOSITION_ID = "HookContentCta";
export const WIDTH = 1080;
export const HEIGHT = 1920;
export const FPS = 30;
export const CTA_SEC = 3;
export const FADE_FRAMES = 8;

export function clipFrames(clip: { startSec: number; endSec: number }): number {
  return Math.max(1, Math.round((clip.endSec - clip.startSec) * FPS));
}

export function ctaFrames(): number {
  return CTA_SEC * FPS;
}

export function totalFrames(timeline: Pick<Timeline, "clips">): number {
  return timeline.clips.reduce((sum, c) => sum + clipFrames(c), 0) + ctaFrames();
}
