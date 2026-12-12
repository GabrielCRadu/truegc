// Checks the frame math of the composition without rendering.
//
//   pnpm --filter @truegc/renderer check:timing
//
// Fades: every sequence length 1..40 must give a valid interpolate range
// (Remotion throws on a non-increasing input range). Captions: clamped to the
// clips and never overlapping. Clip clamping: segments stay in the source.

import assert from "node:assert/strict";
import { interpolate } from "remotion";
import { clampSegment } from "../src/local-media";
import { captionSlots, FADE_FRAMES, fadeInputRange, FPS } from "../src/remotion/timing";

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

console.log("timing ok");
