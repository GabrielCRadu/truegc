import { run } from "./exec";

// One decode for both checks. The SHORTER side is scaled to 480 px first so
// scores are comparable between 720p, 1080p and 4K clips and decoding stays
// cheap. blackdetect sees every frame, blurdetect 2 fps. pix_th 0.10 keeps
// dark-but-visible festival night shots out of the black count.
const FILTER = [
  "scale='if(gt(iw,ih),-2,480)':'if(gt(iw,ih),480,-2)'",
  "blackdetect=d=0.1:pix_th=0.10",
  "fps=2",
  "blurdetect",
  "metadata=print:key=lavfi.blur",
].join(",");

export type VideoMeasures = {
  /** Fraction (0..1) of the clip that is black. */
  blackRatio: number;
  /** Average blur, higher = blurrier. */
  blurScore: number;
};

export async function measureVideo(
  filePath: string,
  durationSec: number,
  opts: { timeoutMs?: number; signal?: AbortSignal } = {},
): Promise<VideoMeasures> {
  const r = await run("ffmpeg", ["-hide_banner", "-nostats", "-i", filePath, "-vf", FILTER, "-an", "-f", "null", "-"], {
    timeoutMs: opts.timeoutMs ?? 60_000,
    signal: opts.signal,
  });
  if (r.code !== 0) throw new Error(`video checks failed for ${filePath}: ${r.stderr.trim().split("\n").pop()}`);

  let blackSec = 0;
  for (const m of r.stderr.matchAll(/black_duration:([\d.]+)/g)) blackSec += Number(m[1]);

  // Frames without edges (dark warm-up, flat colour) report nan: average only
  // the finite ones. No finite frame at all -> 0, the black check covers it.
  const blur = [...r.stderr.matchAll(/lavfi\.blur=(\S+)/g)].map((m) => Number(m[1])).filter(Number.isFinite);

  return {
    blackRatio: durationSec > 0 ? Math.min(1, Math.max(0, blackSec / durationSec)) : 0,
    blurScore: blur.length ? blur.reduce((a, b) => a + b, 0) / blur.length : 0,
  };
}
