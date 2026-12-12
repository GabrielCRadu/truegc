import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { measureBlackRatio } from "./black";
import { probe } from "./probe";
import { makeClip, makeTmpDir } from "./test-helpers";

const tmp = makeTmpDir();
const clips: Record<string, string> = {};

beforeAll(() => {
  clips.normal = makeClip(tmp.dir, { name: "normal.mp4", video: "testsrc=s=320x240:r=25", durationSec: 2 });
  clips.black = makeClip(tmp.dir, { name: "black.mp4", video: "color=c=black:s=320x240:r=25", durationSec: 2 });
  // night-style dark grey: dark but not black, must NOT count as black
  clips.night = makeClip(tmp.dir, { name: "night.mp4", video: "color=c=0x303030:s=320x240:r=25", durationSec: 2 });
  // first second black, second second normal
  clips.half = makeClip(tmp.dir, {
    name: "half.mp4",
    video: "testsrc=s=320x240:r=25",
    durationSec: 2,
    extra: ["-vf", "drawbox=x=0:y=0:w=iw:h=ih:color=black:t=fill:enable='lt(t,1)'"],
  });
});
afterAll(() => tmp.cleanup());

async function ratio(name: string): Promise<number> {
  const p = await probe(clips[name]!);
  return measureBlackRatio(clips[name]!, p.durationSec);
}

describe("measureBlackRatio", () => {
  it("is ~0 for a normal clip", async () => {
    expect(await ratio("normal")).toBeLessThan(0.05);
  });

  it("is ~1 for an all-black clip", async () => {
    expect(await ratio("black")).toBeGreaterThan(0.95);
  });

  it("does not treat a dark-grey night shot as black", async () => {
    expect(await ratio("night")).toBeLessThan(0.05);
  });

  it("is ~0.5 when half of the clip is black", async () => {
    const r = await ratio("half");
    expect(r).toBeGreaterThan(0.4);
    expect(r).toBeLessThan(0.6);
  });

  it("stays within 0..1 and returns 0 for a zero duration", async () => {
    expect(await measureBlackRatio(clips.black!, 0)).toBe(0);
    expect(await measureBlackRatio(clips.black!, 0.5)).toBeLessThanOrEqual(1);
  });
});
