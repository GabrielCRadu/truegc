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

// Frames of fade in (and out) for a sequence of `len` frames, at most `max`.
// Keeps at least one full frame between fade in and fade out so the
// interpolate input range [0, fade, len - fade, len] is strictly increasing
// (Remotion throws otherwise). 0 means no fade.
export function fadeLength(len: number, max: number = FADE_FRAMES): number {
  const fade = Math.min(max, Math.floor((len - 1) / 2));
  return fade >= 1 ? fade : 0;
}

/** Input range for a fade in/out over `len` frames, or null for no fade. */
export function fadeInputRange(len: number, max: number = FADE_FRAMES): number[] | null {
  const fade = fadeLength(len, max);
  return fade > 0 ? [0, fade, len - fade, len] : null;
}

export type CaptionSlot = { index: number; from: number; len: number };

/**
 * Frame slots for captions: clamped to [0, clipsTotal) so no caption is drawn
 * over the CTA card, and never overlapping (a caption that starts before the
 * previous one ends starts where the previous one ends). Captions left with
 * no frames are dropped. `index` points into the input array.
 */
export function captionSlots(
  captions: ReadonlyArray<{ startSec: number; endSec: number }>,
  clipsTotal: number,
): CaptionSlot[] {
  const order = captions
    .map((c, index) => ({ index, start: Math.round(c.startSec * FPS), end: Math.round(c.endSec * FPS) }))
    .sort((a, b) => a.start - b.start || a.index - b.index);
  const slots: CaptionSlot[] = [];
  let cursor = 0;
  for (const c of order) {
    const from = Math.max(0, c.start, cursor);
    const end = Math.min(c.end, clipsTotal);
    if (end - from < 1) continue;
    slots.push({ index: c.index, from, len: end - from });
    cursor = end;
  }
  return slots;
}
