import { run } from "./exec";

/** EBU R128 measurement floor: what ebur128 reports for digital silence. */
export const FLOOR_LUFS = -70;
/** At or below this integrated loudness a clip counts as silent. */
export const SILENT_LUFS = -60;

export type Loudness = { loudnessLufs: number; silent: boolean };

/**
 * Integrated loudness (LUFS) via ffmpeg ebur128.
 * Pass hasAudio from probe(): a file with no audio stream is reported as
 * silent at FLOOR_LUFS without starting ffmpeg (the contract needs a number).
 * Silence is a flag, not a rejection: music-only or muted festival clips are fine.
 */
export async function measureLoudness(
  filePath: string,
  hasAudio: boolean,
  opts: { timeoutMs?: number; signal?: AbortSignal } = {},
): Promise<Loudness> {
  if (!hasAudio) return { loudnessLufs: FLOOR_LUFS, silent: true };

  const r = await run("ffmpeg", ["-hide_banner", "-nostats", "-i", filePath, "-vn", "-af", "ebur128", "-f", "null", "-"], {
    timeoutMs: opts.timeoutMs ?? 60_000,
    signal: opts.signal,
  });
  if (r.code !== 0) throw new Error(`ebur128 failed for ${filePath}: ${r.stderr.trim().split("\n").pop()}`);

  // The summary block at the end holds the integrated value on the "I:" line.
  const summary = r.stderr.slice(r.stderr.lastIndexOf("Summary:"));
  const m = summary.match(/\bI:\s+(-?inf|-?[\d.]+)\s+LUFS/);
  const parsed = m ? Number(m[1]!.replace("inf", "Infinity")) : NaN;
  const loudnessLufs = Number.isFinite(parsed) ? Math.max(FLOOR_LUFS, parsed) : FLOOR_LUFS;

  return { loudnessLufs, silent: loudnessLufs <= SILENT_LUFS };
}
