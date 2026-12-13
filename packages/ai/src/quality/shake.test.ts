import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import { checkQuality } from "./check";
import { measureShake } from "./shake";
import { makeClip, makeTmpDir } from "./test-helpers";

const tmp = makeTmpDir();
after(() => tmp.cleanup());
const source = "testsrc2=s=960x720:r=30:d=1,loop=loop=-1:size=1:start=0";
const crop = (name: string, x: string, y: string) =>
  makeClip(tmp.dir, { name, video: source, durationSec: 3, extra: ["-vf", `crop=640:480:x='${x}':y='${y}'`] });

describe("measureShake", () => {
  it("is near zero for a still shot and for a steady pan", async () => {
    assert.ok((await measureShake(crop("still.mp4", "100", "100"))) < 1);
    assert.ok((await measureShake(crop("pan.mp4", "n*2", "100"))) < 3);
  });

  it("is high when the picture jumps around, and the quality gate rejects it", async () => {
    const shaky = crop("shaky.mp4", "150+60*sin(n*2.1)", "120+50*cos(n*2.7)");
    assert.ok((await measureShake(shaky)) > 10);
    const q = await checkQuality(shaky);
    assert.equal(q.ok, false);
    assert.match(q.reason!, /^too shaky/);
  });
});
