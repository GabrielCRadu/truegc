import assert from "node:assert/strict";
import { after as afterAll, before as beforeAll, describe, it } from "node:test";
import { run } from "./exec";
import { probe } from "./probe";
import { addRotation, makeClip, makeTmpDir } from "./test-helpers";

const tmp = makeTmpDir();
let withAudio: string;
let noAudio: string;
let rotated: string;

beforeAll(() => {
  withAudio = makeClip(tmp.dir, {
    name: "av.mp4",
    video: "testsrc=s=320x240:r=25",
    audio: "sine=f=440",
    durationSec: 2,
  });
  noAudio = makeClip(tmp.dir, { name: "v.mp4", video: "testsrc=s=160x120:r=30", durationSec: 1 });
  rotated = addRotation(tmp.dir, withAudio, 90, "rot.mp4");
});
afterAll(() => tmp.cleanup());

describe("run", () => {
  it("captures stdout and exit code", async () => {
    const r = await run("node", ["-e", "console.log('hi')"]);
    assert.equal(r.code, 0);
    assert.equal(r.stdout.trim(), "hi");
  });

  it("captures stderr on a non-zero exit without throwing", async () => {
    const r = await run("node", ["-e", "console.error('bad'); process.exit(3)"]);
    assert.equal(r.code, 3);
    assert.ok(r.stderr.includes("bad"));
  });

  it("rejects when the command does not exist", async () => {
    await assert.rejects(run("definitely-not-a-binary", []));
  });

  it("kills the process and rejects on timeout", async () => {
    await assert.rejects(run("node", ["-e", "setTimeout(()=>{}, 10000)"], { timeoutMs: 200 }), /timed out/i);
  });
});

describe("probe", () => {
  it("reads duration, size, fps and audio presence", async () => {
    const p = await probe(withAudio);
    assert.ok(p.durationSec > 1.8);
    assert.ok(p.durationSec < 2.3);
    assert.equal(p.width, 320);
    assert.equal(p.height, 240);
    assert.ok(Math.abs(p.fps - 25) < 0.1);
    assert.equal(p.rotation, 0);
    assert.equal(p.hasAudio, true);
  });

  it("reports no audio for a video-only file", async () => {
    const p = await probe(noAudio);
    assert.equal(p.hasAudio, false);
    assert.ok(Math.abs(p.fps - 30) < 0.1);
    assert.equal(p.width, 160);
  });

  it("reports rotation and swaps displayed width/height for portrait phone clips", async () => {
    const p = await probe(rotated);
    assert.equal(p.rotation, 90);
    assert.equal(p.width, 240);
    assert.equal(p.height, 320);
  });

  it("throws a clear error for a file that is not a video", async () => {
    await assert.rejects(probe("/definitely/missing.mp4"), /ffprobe failed/i);
  });
});
