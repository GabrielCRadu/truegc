import { afterAll, beforeAll, describe, expect, it } from "vitest";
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
    expect(r.code).toBe(0);
    expect(r.stdout.trim()).toBe("hi");
  });

  it("captures stderr on a non-zero exit without throwing", async () => {
    const r = await run("node", ["-e", "console.error('bad'); process.exit(3)"]);
    expect(r.code).toBe(3);
    expect(r.stderr).toContain("bad");
  });

  it("rejects when the command does not exist", async () => {
    await expect(run("definitely-not-a-binary", [])).rejects.toThrow();
  });

  it("kills the process and rejects on timeout", async () => {
    await expect(run("node", ["-e", "setTimeout(()=>{}, 10000)"], { timeoutMs: 200 })).rejects.toThrow(/timed out/i);
  });
});

describe("probe", () => {
  it("reads duration, size, fps and audio presence", async () => {
    const p = await probe(withAudio);
    expect(p.durationSec).toBeGreaterThan(1.8);
    expect(p.durationSec).toBeLessThan(2.3);
    expect(p.width).toBe(320);
    expect(p.height).toBe(240);
    expect(p.fps).toBeCloseTo(25, 1);
    expect(p.rotation).toBe(0);
    expect(p.hasAudio).toBe(true);
  });

  it("reports no audio for a video-only file", async () => {
    const p = await probe(noAudio);
    expect(p.hasAudio).toBe(false);
    expect(p.fps).toBeCloseTo(30, 1);
    expect(p.width).toBe(160);
  });

  it("reports rotation and swaps displayed width/height for portrait phone clips", async () => {
    const p = await probe(rotated);
    expect(p.rotation).toBe(90);
    expect(p.width).toBe(240);
    expect(p.height).toBe(320);
  });

  it("throws a clear error for a file that is not a video", async () => {
    await expect(probe("/definitely/missing.mp4")).rejects.toThrow(/probe/i);
  });
});
