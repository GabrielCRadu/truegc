// The real ffmpeg conversion used by the Resolve export.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ffmpegMedia, probeNumber } from "../src/export-media.ts";

test("converts a landscape, rotated, silent clip for editing", async () => {
  const dir = await mkdtemp(join(tmpdir(), "truegc-media-"));
  try {
    const raw = join(dir, "raw.mp4");
    const src = join(dir, "src.mp4");
    const out = join(dir, "out.mp4");
    execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "testsrc2=s=640x360:r=25:d=2", "-pix_fmt", "yuv420p", raw]);
    execFileSync("ffmpeg", ["-v", "error", "-display_rotation", "90", "-i", raw, "-c", "copy", src]);

    const seconds = await ffmpegMedia.forEditing(src, out);

    const info = JSON.parse(
      execFileSync("ffprobe", ["-v", "error", "-show_streams", "-of", "json", out], { encoding: "utf8" }),
    ) as { streams: Record<string, any>[] };
    const video = info.streams.find((s) => s.codec_type === "video")!;
    const audio = info.streams.find((s) => s.codec_type === "audio")!;
    assert.deepEqual([video.width, video.height, video.r_frame_rate], [1080, 1920, "30/1"]);
    assert.equal(video.side_data_list?.some((d: any) => d.rotation) ?? false, false);
    assert.deepEqual([audio.sample_rate, audio.channels], ["48000", 2]);
    assert.ok(Math.abs(seconds - 2) < 0.1, `seconds ${seconds}`);
    assert.equal(seconds, Number(video.nb_frames) / 30);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("reads a number from ffprobe even when a phone clip adds a comma after it", () => {
  assert.equal(probeNumber("107,\r\n"), 107);
  assert.equal(probeNumber("3.566667\n"), 3.566667);
  // Never let a missing value reach the timeline as NaN.
  assert.throws(() => probeNumber("N/A"), /ffprobe/);
  assert.throws(() => probeNumber(""), /ffprobe/);
});
