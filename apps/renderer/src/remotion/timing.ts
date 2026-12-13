import type { Ease, Keyframe, Timeline, TimelineClip, TimelineOptions, TransitionKind } from "@truegc/contracts";

// Pure timing helpers shared by the composition and the Node side.

export const COMPOSITION_ID = "HookContentCta";
export const WIDTH = 1080;
export const HEIGHT = 1920;
export const FPS = 30;
export const CTA_SEC = 3;
export const FADE_FRAMES = 8;
/** Length of a slide or zoom transition (into a clip or the end card). */
export const TRANSITION_FRAMES = 12;
/** Music fade in at the start and fade out at the end of the video. */
export const MUSIC_FADE_IN_FRAMES = 15;
export const MUSIC_FADE_OUT_FRAMES = 30;
/** Music level under the clips when clip audio is on (end card gets full level). */
export const MUSIC_DUCK = 0.5;
export const MUSIC_DUCK_RAMP_FRAMES = 10;
/** A transition sound plays for at most this long. */
export const SOUND_MAX_FRAMES = 2 * FPS;
export const SOUND_VOLUME = 0.8;

export const DEFAULT_OPTIONS: TimelineOptions = {
  logoOverlay: true,
  captions: true,
  endCard: true,
  clipAudio: true,
};

// The parts of a Timeline that decide the frame layout. template and options
// are optional so callers with an older timeline shape keep working.
export type TimingInput = Pick<Timeline, "clips"> & Partial<Pick<Timeline, "template" | "options">>;

export function timelineOptions(t: Partial<Pick<Timeline, "options">>): TimelineOptions {
  return { ...DEFAULT_OPTIONS, ...(t.options ?? {}) };
}

export function transitionKind(t: Partial<Pick<Timeline, "transition">>): TransitionKind {
  return t.transition?.kind ?? "fade";
}

/** Clips actually rendered: the single template uses only the first clip. */
export function renderedClips(t: TimingInput): TimelineClip[] {
  return t.template === "single" ? t.clips.slice(0, 1) : t.clips;
}

export function clipFrames(clip: { startSec: number; endSec: number }): number {
  return Math.max(1, Math.round((clip.endSec - clip.startSec) * FPS));
}

/** End card frames: 0 when options.endCard is false. */
export function ctaFrames(t?: Partial<Pick<Timeline, "options">>): number {
  return t && !timelineOptions(t).endCard ? 0 : CTA_SEC * FPS;
}

export type ClipSlot = { clip: TimelineClip; from: number; len: number };

export type Layout = {
  clips: ClipSlot[];
  clipsTotal: number;
  ctaFrom: number;
  ctaLen: number; // 0 = no end card
  total: number; // always >= 1 (Remotion needs at least one frame)
  /** Frames where one part ends and the next begins (clip -> clip, last clip -> end card). */
  boundaries: number[];
};

export function layout(t: TimingInput): Layout {
  const clips: ClipSlot[] = [];
  let cursor = 0;
  for (const clip of renderedClips(t)) {
    const len = clipFrames(clip);
    clips.push({ clip, from: cursor, len });
    cursor += len;
  }
  const clipsTotal = cursor;
  const ctaLen = ctaFrames(t);
  const boundaries = clips.slice(1).map((c) => c.from);
  if (ctaLen > 0 && clips.length > 0) boundaries.push(clipsTotal);
  return {
    clips,
    clipsTotal,
    ctaFrom: clipsTotal,
    ctaLen,
    total: Math.max(1, clipsTotal + ctaLen),
    boundaries,
  };
}

export function totalFrames(t: TimingInput): number {
  return layout(t).total;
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

/** Input range for a fade out only at the end of `len` frames, or null. */
export function fadeOutInputRange(len: number, max: number = FADE_FRAMES): number[] | null {
  const fade = Math.min(max, len - 1);
  return fade >= 1 ? [len - fade, len] : null;
}

/**
 * Frames of a slide or zoom transition at the start of a part of `len`
 * frames: at most `max`, and at most half the part so it is mostly seen
 * settled. 0 means a hard cut.
 */
export function transitionLength(len: number, max: number = TRANSITION_FRAMES): number {
  const t = Math.min(max, Math.floor(len / 2));
  return t >= 1 ? t : 0;
}

/**
 * 0..1 progress of a transition of `len` frames at `frame` (eased out).
 * The incoming part is fully in on frame len - 1, so a 1-frame transition is
 * a hard cut. Never throws; 1 for len <= 0.
 */
export function transitionProgress(frame: number, len: number): number {
  if (!(len > 0)) return 1;
  const p = Math.min(1, Math.max(0, (frame + 1) / len));
  return 1 - Math.pow(1 - p, 3);
}

/**
 * Music gain 0..1 at `frame` of a video of `total` frames: a short fade in,
 * a fade out over the last second, and (when `duck`) a lower level while the
 * clips play, back to full level over the end card.
 */
export function musicGain(frame: number, total: number, clipsTotal: number, duck: boolean): number {
  if (total <= 0 || frame < 0 || frame >= total) return 0;
  const fadeIn = Math.min(MUSIC_FADE_IN_FRAMES, Math.floor(total / 3));
  const fadeOut = Math.min(MUSIC_FADE_OUT_FRAMES, Math.floor(total / 2));
  const inGain = fadeIn >= 1 ? Math.min(1, (frame + 1) / fadeIn) : 1;
  const outGain = fadeOut >= 1 ? Math.min(1, (total - 1 - frame) / fadeOut) : 1;
  let level = 1;
  if (duck) {
    const ramp = Math.min(1, Math.max(0, (frame - clipsTotal + 1) / MUSIC_DUCK_RAMP_FRAMES));
    level = MUSIC_DUCK + (1 - MUSIC_DUCK) * ramp;
  }
  return Math.max(0, Math.min(1, inGain * outGain * level));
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

// ---------- Creative edit keyframes ----------

export type Pose = { x: number; y: number; scale: number; rotate: number; opacity: number; blur: number };
export const REST_POSE: Pose = { x: 0, y: 0, scale: 1, rotate: 0, opacity: 1, blur: 0 };

export function eased(p: number, ease: Ease = "out"): number {
  const t = Math.min(1, Math.max(0, p));
  if (ease === "linear") return t;
  if (ease === "in") return t * t * t;
  if (ease === "inOut") return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  if (ease === "overshoot") return 1 + 2.7 * Math.pow(t - 1, 3) + 1.7 * Math.pow(t - 1, 2);
  return 1 - Math.pow(1 - t, 3);
}

/** Pose between `from` and `to` at eased progress p. Missing values are at rest. */
export function mixPose(from: Partial<Pose>, to: Partial<Pose>, p: number): Pose {
  const out = { ...REST_POSE };
  for (const k of Object.keys(out) as (keyof Pose)[]) {
    const a = from[k] ?? REST_POSE[k];
    const b = to[k] ?? REST_POSE[k];
    out[k] = a + (b - a) * p;
  }
  return out;
}

/** Pose of a keyframed motion at `sec`: held before the first and after the last. */
export function poseAt(motion: ReadonlyArray<Keyframe> | undefined, sec: number): Pose {
  if (!motion || motion.length === 0) return REST_POSE;
  const keys = [...motion].sort((a, b) => a.atSec - b.atSec);
  const next = keys.findIndex((k) => k.atSec > sec);
  if (next === 0) return mixPose(keys[0]!, keys[0]!, 1);
  if (next === -1) return mixPose(keys[keys.length - 1]!, keys[keys.length - 1]!, 1);
  const a = keys[next - 1]!;
  const b = keys[next]!;
  return mixPose(a, b, eased((sec - a.atSec) / (b.atSec - a.atSec), b.ease));
}
