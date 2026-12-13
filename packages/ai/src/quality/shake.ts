// Camera shake: how much the global motion changes from one frame to the next.
// A still shot and a steady pan both score near 0, a shaking hand scores high.
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { run } from "./exec";

const FILTER = "scale=480:-2,fps=15,vidstabdetect=shakiness=10:accuracy=15:fileformat=ascii:result=motion.trf";

const median = (values: number[]) => values.sort((a, b) => a - b)[values.length >> 1] ?? 0;

export async function measureShake(filePath: string, opts: { timeoutMs?: number; signal?: AbortSignal } = {}): Promise<number> {
  // ffmpeg runs inside the temp folder: no Windows path escaping in the filter.
  const dir = await mkdtemp(join(tmpdir(), "truegc-shake-"));
  try {
    const r = await run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-i", resolve(filePath), "-vf", FILTER, "-an", "-f", "null", "-"], {
      timeoutMs: opts.timeoutMs ?? 60_000,
      signal: opts.signal,
      cwd: dir,
    });
    if (r.code !== 0) throw new Error(`shake check failed (ffmpeg needs libvidstab): ${r.stderr.trim().split("\n").pop()}`);
    const motion = (await readFile(join(dir, "motion.trf"), "utf8"))
      .split("\n")
      .filter((line) => line.startsWith("Frame"))
      .map((line) => {
        const moves = [...line.matchAll(/\(LM (-?\d+) (-?\d+)/g)];
        return [median(moves.map((m) => Number(m[1]))), median(moves.map((m) => Number(m[2])))] as const;
      })
      // The first frame has nothing to compare with.
      .slice(1);
    const changes = motion.slice(1).map((m, i) => Math.hypot(m[0] - motion[i]![0], m[1] - motion[i]![1]));
    return changes.length ? changes.reduce((a, b) => a + b, 0) / changes.length : 0;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
