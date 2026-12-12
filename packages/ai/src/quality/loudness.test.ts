import assert from "node:assert/strict";
import { after as afterAll, before as beforeAll, describe, it } from "node:test";
import { FLOOR_LUFS, SILENT_LUFS, measureLoudness } from "./loudness";
import { makeClip, makeTmpDir } from "./test-helpers";

const tmp = makeTmpDir();
const clips: Record<string, string> = {};
const video = "color=c=gray:s=160x120:r=25";

beforeAll(() => {
  clips.loud = makeClip(tmp.dir, { name: "loud.mp4", video, audio: "sine=f=440,volume=0.8", durationSec: 3 });
  clips.quiet = makeClip(tmp.dir, { name: "quiet.mp4", video, audio: "sine=f=440,volume=0.02", durationSec: 3 });
  clips.silent = makeClip(tmp.dir, { name: "silent.mp4", video, audio: "anullsrc=r=44100:cl=mono", durationSec: 3 });
  clips.noAudio = makeClip(tmp.dir, { name: "noaudio.mp4", video, durationSec: 3 });
});
afterAll(() => tmp.cleanup());

describe("measureLoudness", () => {
  it("measures a normal-level clip as audible", async () => {
    const r = await measureLoudness(clips.loud!, true);
    assert.ok(r.loudnessLufs > -30 && r.loudnessLufs < -15, `got ${r.loudnessLufs}`);
    assert.equal(r.silent, false);
  });

  it("measures a quiet clip lower than a loud one", async () => {
    const loud = await measureLoudness(clips.loud!, true);
    const quiet = await measureLoudness(clips.quiet!, true);
    assert.ok(quiet.loudnessLufs < loud.loudnessLufs - 20);
  });

  it("flags digital silence as silent at the floor value", async () => {
    const r = await measureLoudness(clips.silent!, true);
    assert.equal(r.silent, true);
    assert.equal(r.loudnessLufs, FLOOR_LUFS);
  });

  it("treats a file without an audio stream as silent without running ffmpeg", async () => {
    const r = await measureLoudness(clips.noAudio!, false);
    assert.deepEqual(r, { loudnessLufs: FLOOR_LUFS, silent: true });
  });

  it("keeps the silence threshold above the floor", () => {
    assert.ok(SILENT_LUFS > FLOOR_LUFS);
  });

  it("rejects when the file is unreadable", async () => {
    await assert.rejects(measureLoudness("/definitely/missing.mp4", true), /ebur128 failed/i);
  });
});
