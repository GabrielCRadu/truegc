import assert from "node:assert/strict";
import { after as afterAll, before as beforeAll, describe, it } from "node:test";
import { measureBlurScore } from "./blur";
import { makeClip, makeTmpDir } from "./test-helpers";

const tmp = makeTmpDir();
const clips: Record<string, string> = {};
const src = "testsrc2=s=640x360:r=25";

beforeAll(() => {
  clips.sharp = makeClip(tmp.dir, { name: "sharp.mp4", video: src, durationSec: 2 });
  clips.soft = makeClip(tmp.dir, { name: "soft.mp4", video: src, durationSec: 2, extra: ["-vf", "gblur=sigma=4"] });
  clips.blurry = makeClip(tmp.dir, { name: "blurry.mp4", video: src, durationSec: 2, extra: ["-vf", "gblur=sigma=15"] });
  clips.flat = makeClip(tmp.dir, { name: "flat.mp4", video: "color=c=0x303030:s=640x360:r=25", durationSec: 2 });
  clips.sharpHd = makeClip(tmp.dir, { name: "sharp-hd.mp4", video: "testsrc2=s=1280x720:r=25", durationSec: 2 });
});
afterAll(() => tmp.cleanup());

describe("measureBlurScore (higher = blurrier)", () => {
  it("orders sharp < soft < blurry", async () => {
    const [a, b, c] = await Promise.all([
      measureBlurScore(clips.sharp!),
      measureBlurScore(clips.soft!),
      measureBlurScore(clips.blurry!),
    ]);
    assert.ok(a < b, `sharp ${a} should be below soft ${b}`);
    assert.ok(b < c, `soft ${b} should be below blurry ${c}`);
  });

  it("puts a sharp clip low and a very blurry clip high", async () => {
    assert.ok((await measureBlurScore(clips.sharp!)) < 8);
    assert.ok((await measureBlurScore(clips.blurry!)) > 25);
  });

  it("returns a finite 0 for a clip with no edges (flat colour)", async () => {
    assert.equal(await measureBlurScore(clips.flat!), 0);
  });

  it("gives similar scores for the same content at different resolutions", async () => {
    const lo = await measureBlurScore(clips.sharp!);
    const hi = await measureBlurScore(clips.sharpHd!);
    assert.ok(Math.abs(lo - hi) / lo < 0.5, `640x360 ${lo} vs 1280x720 ${hi}`);
  });

  it("rejects when the file is unreadable", async () => {
    await assert.rejects(measureBlurScore("/definitely/missing.mp4"), /video checks failed/i);
  });
});
