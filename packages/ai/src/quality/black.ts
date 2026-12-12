import { run } from "./exec";

/**
 * Fraction (0..1) of the clip that is black, via ffmpeg blackdetect.
 * pix_th 0.10 keeps dark-but-visible festival night shots out of the count.
 * Pass durationSec from probe() to avoid probing twice.
 */
export async function measureBlackRatio(filePath: string, durationSec: number): Promise<number> {
  if (!(durationSec > 0)) return 0;

  const r = await run(
    "ffmpeg",
    ["-hide_banner", "-nostats", "-i", filePath, "-vf", "blackdetect=d=0.1:pix_th=0.10", "-an", "-f", "null", "-"],
    { timeoutMs: 60_000 },
  );
  if (r.code !== 0) throw new Error(`blackdetect failed for ${filePath}: ${r.stderr.trim().split("\n").pop()}`);

  let blackSec = 0;
  for (const m of r.stderr.matchAll(/black_duration:([\d.]+)/g)) blackSec += Number(m[1]);

  return Math.min(1, Math.max(0, blackSec / durationSec));
}
