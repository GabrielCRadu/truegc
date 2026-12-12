// Test-only: generate small synthetic clips with ffmpeg so quality checks can be
// tested without real fixtures. Not exported from the package index.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export type ClipSpec = {
  name: string;
  /** ffmpeg lavfi video source, e.g. "testsrc=s=320x240:r=25" or "color=c=black:s=320x240:r=25" */
  video: string;
  /** ffmpeg lavfi audio source, e.g. "sine=f=440"; omit for a silent file with no audio stream */
  audio?: string;
  durationSec: number;
  /** extra output args, e.g. ["-vf", "gblur=sigma=20"] */
  extra?: string[];
};

export function makeTmpDir(): { dir: string; cleanup: () => void } {
  const dir = mkdtempSync(join(tmpdir(), "truegc-clips-"));
  return { dir, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

export function makeClip(dir: string, spec: ClipSpec): string {
  const out = join(dir, spec.name);
  const args = ["-v", "error", "-y", "-f", "lavfi", "-i", `${spec.video}`];
  if (spec.audio) args.push("-f", "lavfi", "-i", spec.audio);
  args.push("-t", String(spec.durationSec), ...(spec.extra ?? []));
  args.push("-c:v", "libx264", "-pix_fmt", "yuv420p");
  if (spec.audio) args.push("-c:a", "aac");
  args.push(out);
  execFileSync("ffmpeg", args);
  return out;
}

/** Re-mux a clip with a display rotation flag (phone-style portrait metadata). */
export function addRotation(dir: string, input: string, degrees: number, name: string): string {
  const out = join(dir, name);
  execFileSync("ffmpeg", ["-v", "error", "-y", "-display_rotation", String(degrees), "-i", input, "-c", "copy", out]);
  return out;
}
