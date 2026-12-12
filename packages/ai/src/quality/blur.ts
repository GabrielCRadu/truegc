import { run } from "./exec";

// Sample 2 frames per second and scale the SHORTER side to 480 px so scores
// are comparable between 720p, 1080p and 4K phone clips, and the check stays fast.
const FILTER =
  "fps=2,scale='if(gt(iw,ih),-2,480)':'if(gt(iw,ih),480,-2)',blurdetect";

/**
 * Average blur of a clip via ffmpeg blurdetect. Higher = blurrier.
 * Measured: sharp test pattern ~5, gaussian sigma 4 ~14, sigma 15 ~40.
 * A clip with no edges at all (flat colour) has no blur measure; returns 0
 * because that case is caught by the black/flat checks, not by blur.
 */
export async function measureBlurScore(filePath: string): Promise<number> {
  const r = await run("ffmpeg", ["-hide_banner", "-nostats", "-i", filePath, "-vf", FILTER, "-an", "-f", "null", "-"], {
    timeoutMs: 60_000,
  });
  if (r.code !== 0) throw new Error(`blurdetect failed for ${filePath}: ${r.stderr.trim().split("\n").pop()}`);

  const m = r.stderr.match(/blur mean:\s*(\S+)/);
  const value = m ? Number(m[1]) : NaN;
  return Number.isFinite(value) ? value : 0;
}
