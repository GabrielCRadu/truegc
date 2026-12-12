import assert from "node:assert/strict";
import { after as afterAll, before as beforeAll, describe, it } from "node:test";
import { Quality } from "@truegc/contracts";
import { QUALITY_THRESHOLDS, checkQuality } from "./check";
import { makeClip, makeTmpDir } from "./test-helpers";

const tmp = makeTmpDir();
const clips: Record<string, string> = {};
const busy = "testsrc2=s=640x360:r=25";
const tone = "sine=f=440,volume=0.8";

beforeAll(() => {
  clips.good = makeClip(tmp.dir, { name: "good.mp4", video: busy, audio: tone, durationSec: 3 });
  clips.short = makeClip(tmp.dir, { name: "short.mp4", video: busy, audio: tone, durationSec: 1 });
  clips.black = makeClip(tmp.dir, { name: "black.mp4", video: "color=c=black:s=640x360:r=25", audio: tone, durationSec: 3 });
  clips.blurry = makeClip(tmp.dir, { name: "blurry.mp4", video: busy, audio: tone, durationSec: 3, extra: ["-vf", "gblur=sigma=15"] });
  // dark but visible and with edges: must pass (festival night shot)
  clips.night = makeClip(tmp.dir, {
    name: "night.mp4",
    video: busy,
    audio: tone,
    durationSec: 3,
    extra: ["-vf", "eq=brightness=-0.25:contrast=0.9"],
  });
  clips.noSound = makeClip(tmp.dir, { name: "nosound.mp4", video: busy, durationSec: 3 });
  clips.shortAndBlurry = makeClip(tmp.dir, { name: "sb.mp4", video: busy, audio: tone, durationSec: 1, extra: ["-vf", "gblur=sigma=15"] });
});
afterAll(() => tmp.cleanup());

describe("checkQuality", () => {
  it("accepts a good clip and matches the contract", async () => {
    const q = await checkQuality(clips.good!);
    assert.equal(q.ok, true);
    assert.equal(q.reason, undefined);
    assert.ok(q.durationSec > 2.5 && q.durationSec < 3.5);
    Quality.parse(q);
  });

  it("rejects a clip shorter than the minimum duration", async () => {
    const q = await checkQuality(clips.short!);
    assert.equal(q.ok, false);
    assert.match(q.reason!, /short/i);
  });

  it("rejects a mostly black clip", async () => {
    const q = await checkQuality(clips.black!);
    assert.equal(q.ok, false);
    assert.match(q.reason!, /dark|black/i);
    assert.ok(q.blackRatio > QUALITY_THRESHOLDS.maxBlackRatio);
  });

  it("rejects an extremely blurry clip", async () => {
    const q = await checkQuality(clips.blurry!);
    assert.equal(q.ok, false);
    assert.match(q.reason!, /blur/i);
  });

  it("is lenient with a dark night-style clip that still has detail", async () => {
    const q = await checkQuality(clips.night!);
    assert.equal(q.ok, true, q.reason);
  });

  it("accepts a clip without sound but flags it in the reason", async () => {
    const q = await checkQuality(clips.noSound!);
    assert.equal(q.ok, true);
    assert.match(q.reason!, /no sound|silent/i);
    Quality.parse(q);
  });

  it("lists every problem when there are several", async () => {
    const q = await checkQuality(clips.shortAndBlurry!);
    assert.equal(q.ok, false);
    assert.match(q.reason!, /short/i);
    assert.match(q.reason!, /blur/i);
  });

  it("throws for a file that is not readable media", async () => {
    await assert.rejects(checkQuality("/definitely/missing.mp4"), /ffprobe failed/i);
  });
});

describe("checkQuality limits", () => {
  const extra = makeTmpDir();
  afterAll(() => extra.cleanup());

  it("rejects a clip over the maximum duration without decoding it", async () => {
    const long = makeClip(extra.dir, { name: "long.mp4", video: "color=c=gray:s=64x64:r=5", durationSec: 61 });
    const q = await checkQuality(long);
    assert.equal(q.ok, false);
    assert.match(q.reason!, /too long/);
  });

  it("still catches blur when the clip starts with edgeless frames", async () => {
    const clip = makeClip(extra.dir, {
      name: "warmup.mp4",
      video: "testsrc2=s=640x360:r=25",
      durationSec: 4,
      extra: ["-vf", "gblur=sigma=15,drawbox=color=black:t=fill:enable='lt(t,1)'"],
    });
    const q = await checkQuality(clip);
    assert.match(q.reason ?? "", /blur/);
  });

  it("stops when aborted", async () => {
    const clip = makeClip(extra.dir, { name: "a.mp4", video: "testsrc2=s=64x64:r=5", durationSec: 3 });
    await assert.rejects(checkQuality(clip, { signal: AbortSignal.abort() }), /aborted/);
  });
});
