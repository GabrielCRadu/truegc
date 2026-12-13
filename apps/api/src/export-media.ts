// Makes attendee clips safe to edit. Phones store clips at odd frame rates and
// with rotation flags, which an editing timeline reads wrong: every clip in the
// export is converted to the same format the timeline declares.

import { execFile } from "node:child_process";
import { promisify } from "node:util";

export interface MediaTools {
  /** Write `src` as 1080x1920, constant 30 fps, stereo 48 kHz. Returns its length in seconds. */
  forEditing(src: string, dest: string): Promise<number>;
  /** Length of a media file in seconds. */
  duration(path: string): Promise<number>;
}

const run = promisify(execFile);
const OPTS = { maxBuffer: 16 * 1024 * 1024, timeout: 300_000, windowsHide: true };

const probe = async (path: string, args: string[]) =>
  (await run("ffprobe", ["-v", "error", ...args, "-of", "csv=p=0", path], OPTS)).stdout.trim();

/** The first value of ffprobe's csv output; clips with side data print "107,". */
export function probeNumber(output: string): number {
  const n = Number.parseFloat(output);
  if (!Number.isFinite(n) || n <= 0) throw new Error(`ffprobe gave no usable number: "${output.trim()}"`);
  return n;
}

export const ffmpegMedia: MediaTools = {
  async forEditing(src, dest) {
    const hasAudio = (await probe(src, ["-select_streams", "a", "-show_entries", "stream=index"])) !== "";
    await run(
      "ffmpeg",
      [
        "-v", "error", "-y", "-i", src,
        // A clip without sound gets silence: the timeline expects audio on every clip.
        ...(hasAudio ? [] : ["-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo"]),
        "-map", "0:v:0", "-map", hasAudio ? "0:a:0" : "1:a:0", "-shortest",
        "-vf", "scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:-1:-1,setsar=1,fps=30",
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2",
        "-movflags", "+faststart", dest,
      ],
      OPTS,
    );
    // Count frames: the timeline must never point past the last one.
    const frames = probeNumber(await probe(dest, ["-select_streams", "v:0", "-show_entries", "stream=nb_frames"]));
    return frames / 30;
  },

  async duration(path) {
    return probeNumber(await probe(path, ["-show_entries", "format=duration"]));
  },
};
