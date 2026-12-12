// Checks the frame math of the composition without rendering.
//
//   pnpm --filter @truegc/renderer check:timing
//
// Fades: every sequence length 1..40 must give a valid interpolate range
// (Remotion throws on a non-increasing input range). Slide / zoom: progress
// stays in 0..1 and the part settles inside its own length. Music gain stays
// in 0..1 and ends silent. Layout: endCard / single change the duration.
// Captions: clamped to the clips and never overlapping. Clip clamping:
// segments stay in the source. Optional media: dropped when not downloaded.

import assert from "node:assert/strict";
import { interpolate } from "remotion";
import type { Timeline } from "@truegc/contracts";
import { applyOptionalMedia, clampSegment, contentType, mediaToDownload, pickExt } from "../src/local-media";
import {
  captionSlots,
  CTA_SEC,
  FADE_FRAMES,
  fadeInputRange,
  fadeOutInputRange,
  FPS,
  layout,
  musicGain,
  totalFrames,
  TRANSITION_FRAMES,
  transitionLength,
  transitionProgress,
} from "../src/remotion/timing";

for (const max of [FADE_FRAMES, 5]) {
  for (let len = 1; len <= 40; len++) {
    const range = fadeInputRange(len, max);
    for (let f = -1; f <= len + 1; f++) {
      const v = range
        ? interpolate(f, range, [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })
        : 1;
      assert.ok(v >= 0 && v <= 1, `fade len=${len} f=${f} v=${v}`);
    }
    if (len >= 3) assert.ok(range, `len=${len} should fade`);
  }
}

// Captions: overlap and past-the-clips cases.
const clipsTotal = 5 * FPS;
const slots = captionSlots(
  [
    { startSec: 0, endSec: 2 },
    { startSec: 1, endSec: 3 }, // overlaps the first
    { startSec: 1.2, endSec: 1.8 }, // fully inside the first two: dropped
    { startSec: 4, endSec: 9 }, // runs over the CTA card: clamped
    { startSec: 6, endSec: 8 }, // only over the CTA card: dropped
    { startSec: 2, endSec: 2 }, // empty: dropped
  ],
  clipsTotal,
);
assert.deepEqual(
  slots.map((s) => s.index),
  [0, 1, 3],
);
for (let i = 0; i < slots.length; i++) {
  const s = slots[i]!;
  assert.ok(s.len >= 1 && s.from >= 0 && s.from + s.len <= clipsTotal, `slot ${i} in range`);
  if (i > 0) assert.ok(s.from >= slots[i - 1]!.from + slots[i - 1]!.len, `slot ${i} no overlap`);
}

// Clip segments clamped to the source duration.
assert.deepEqual(clampSegment(1, 5, 6), { startSec: 1, endSec: 5 });
assert.deepEqual(clampSegment(2, 10, 6), { startSec: 2, endSec: 6 });
assert.deepEqual(clampSegment(5.9, 10, 6), { startSec: 5.5, endSec: 6 });
assert.deepEqual(clampSegment(8, 10, 6), { startSec: 5.5, endSec: 6 });
assert.deepEqual(clampSegment(0, 0.1, 6), { startSec: 0, endSec: 0.1 });
assert.deepEqual(clampSegment(-1, 2, 6), { startSec: 0, endSec: 2 });
assert.deepEqual(clampSegment(0, 3, 0.2), { startSec: 0, endSec: 0.2 });
assert.equal(clampSegment(2, 2, 6), null);


// Fade out only (last clip with no end card).
for (let len = 1; len <= 40; len++) {
  const range = fadeOutInputRange(len);
  for (let f = -1; f <= len + 1; f++) {
    const v = range ? interpolate(f, range, [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) : 1;
    assert.ok(v >= 0 && v <= 1, `fade out len=${len} f=${f} v=${v}`);
  }
  if (len >= 2) assert.ok(range, `len=${len} should fade out`);
}

// Slide / zoom: transition length and progress for every part length.
for (const max of [TRANSITION_FRAMES, 1, 0]) {
  for (let len = 1; len <= 40; len++) {
    const t = transitionLength(len, max);
    assert.ok(Number.isInteger(t) && t >= 0 && t <= max && (t === 0 || t < len), `transition len=${len} t=${t}`);
    let last = -1;
    for (let f = -1; f <= len + 1; f++) {
      const p = transitionProgress(f, t);
      assert.ok(Number.isFinite(p) && p >= 0 && p <= 1, `progress len=${len} f=${f} p=${p}`);
      assert.ok(p >= last, `progress never goes back len=${len} f=${f}`);
      last = p;
    }
    // Settled (p = 1) from frame t - 1 on, so a 1-frame transition is a cut.
    assert.equal(transitionProgress(Math.max(0, t - 1), t), 1, `settled len=${len}`);
    if (t >= 2) assert.ok(transitionProgress(0, t) < 1, `moving at frame 0 len=${len}`);
  }
}
assert.equal(transitionProgress(5, 0), 1);
assert.equal(transitionProgress(5, -3), 1);

// Music gain: 0..1 everywhere, silent on the last frame, ducked under clips.
for (const total of [1, 2, 3, 10, 31, 45, 90, 200, 901]) {
  for (const clipsTotal of [0, Math.floor(total / 2), total]) {
    for (const duck of [true, false]) {
      for (let f = -2; f <= total + 1; f++) {
        const g = musicGain(f, total, clipsTotal, duck);
        assert.ok(Number.isFinite(g) && g >= 0 && g <= 1, `music total=${total} f=${f} g=${g}`);
      }
      if (total >= 2) assert.equal(musicGain(total - 1, total, clipsTotal, duck), 0, `music ends silent total=${total}`);
    }
  }
}
assert.equal(musicGain(100, 901, 811, true), 0.5); // under the clips
assert.equal(musicGain(100, 901, 811, false), 1);
assert.equal(musicGain(850, 901, 811, true), 1); // end card, back to full

// Layout and duration per options / template.
const clip = (startSec: number, endSec: number) => ({
  submissionId: "s",
  url: "http://x/a.mp4",
  startSec,
  endSec,
  role: "content" as const,
});
const three = [clip(0, 3), clip(1, 5), clip(2, 4)]; // 90 + 120 + 60 frames
const cta = CTA_SEC * FPS;
assert.equal(totalFrames({ clips: three }), 270 + cta); // old shape still works
assert.equal(totalFrames({ clips: three, template: "hook-content-cta" }), 270 + cta);
assert.equal(
  totalFrames({ clips: three, options: { logoOverlay: true, captions: true, endCard: false, clipAudio: true } }),
  270,
);
assert.equal(totalFrames({ clips: three, template: "single" }), 90 + cta);
assert.equal(
  totalFrames({ clips: three, template: "single", options: { logoOverlay: false, captions: true, endCard: false, clipAudio: true } }),
  90,
);
assert.equal(totalFrames({ clips: [] }), cta);
assert.equal(
  totalFrames({ clips: [], options: { logoOverlay: true, captions: true, endCard: false, clipAudio: true } }),
  1,
);
const lay = layout({ clips: three });
assert.deepEqual(lay.clips.map((c) => [c.from, c.len]), [[0, 90], [90, 120], [210, 60]]);
assert.deepEqual(lay.boundaries, [90, 210, 270]); // two clip changes + into the end card
assert.deepEqual(
  layout({ clips: three, options: { logoOverlay: true, captions: true, endCard: false, clipAudio: true } }).boundaries,
  [90, 210],
);
assert.deepEqual(layout({ clips: three, template: "single" }).boundaries, [90]);

// Optional media: types, which urls are downloaded, and what is dropped.
assert.equal(pickExt("audio/mpeg", "http://x/song", ".mp3"), ".mp3");
assert.equal(pickExt("audio/x-m4a", "http://x/song", ".mp3"), ".m4a");
assert.equal(pickExt("audio/wav; charset=binary", "http://x/s", ".mp3"), ".wav");
assert.equal(pickExt("font/woff2", "http://x/f", ".ttf"), ".woff2");
assert.equal(pickExt("font/woff", "http://x/f", ".ttf"), ".woff");
assert.equal(pickExt("application/octet-stream", "http://x/f.otf?t=1", ".ttf"), ".otf");
assert.equal(pickExt("application/octet-stream", "http://x/f", ".ttf"), ".ttf");
assert.equal(contentType("m1.mp3"), "audio/mpeg");
assert.equal(contentType("m1.m4a"), "audio/mp4");
assert.equal(contentType("m1.wav"), "audio/wav");
assert.equal(contentType("m1.ttf"), "font/ttf");
assert.equal(contentType("m1.otf"), "font/otf");
assert.equal(contentType("m1.woff"), "font/woff");
assert.equal(contentType("m1.woff2"), "font/woff2");
assert.equal(contentType("m1.mp4"), "video/mp4");

const full: Timeline = {
  questId: "q",
  template: "hook-content-cta",
  clips: [clip(0, 3)],
  captions: [],
  brand: {
    logoUrl: "https://cdn.example/logo.png",
    fontUrl: "https://cdn.example/font.ttf",
    primaryColor: "#000",
    accentColor: "#fff",
    font: "Brand",
    ctaText: "Go",
  },
  music: { url: "https://cdn.example/song.mp3", volume: 0.5 },
  transition: { kind: "slide", soundUrl: "https://cdn.example/whoosh.wav" },
};
assert.deepEqual(
  [...mediaToDownload(full).values()],
  ["clip", "logo", "music", "sound", "font"],
);
const dropped: Timeline = structuredClone(full);
applyOptionalMedia(dropped, new Map()); // nothing downloaded
assert.equal(dropped.brand.logoUrl, undefined);
assert.equal(dropped.brand.fontUrl, undefined);
assert.equal(dropped.music, undefined);
assert.deepEqual(dropped.transition, { kind: "slide" });
const kept: Timeline = structuredClone(full);
applyOptionalMedia(
  kept,
  new Map([
    ["https://cdn.example/song.mp3", "http://127.0.0.1:1/m2.mp3"],
    ["https://cdn.example/font.ttf", "http://127.0.0.1:1/m4.ttf"],
  ]),
);
assert.equal(kept.music?.url, "http://127.0.0.1:1/m2.mp3");
assert.equal(kept.music?.volume, 0.5);
assert.equal(kept.brand.fontUrl, "http://127.0.0.1:1/m4.ttf");
assert.equal(kept.transition?.soundUrl, undefined);

console.log("timing ok");
