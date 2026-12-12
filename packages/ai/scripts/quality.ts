// Run the quality gate on real clips to see the numbers and calibrate thresholds.
// Usage: pnpm --filter @truegc/ai quality ../../fixtures/clips/*.mp4
import { basename } from "node:path";
import { QUALITY_THRESHOLDS, checkQuality } from "../src/quality/index.ts";

const files = process.argv.slice(2);
if (files.length === 0) {
  console.error("Usage: pnpm --filter @truegc/ai quality <clip.mp4> [more clips]");
  process.exit(1);
}

console.log("thresholds:", JSON.stringify(QUALITY_THRESHOLDS));
console.log("file".padEnd(24), "ok".padEnd(6), "dur".padEnd(7), "black".padEnd(7), "blur".padEnd(7), "LUFS".padEnd(7), "reason");
for (const f of files) {
  try {
    const q = await checkQuality(f);
    console.log(
      basename(f).padEnd(24),
      String(q.ok).padEnd(6),
      q.durationSec.toFixed(1).padEnd(7),
      q.blackRatio.toFixed(2).padEnd(7),
      q.blurScore.toFixed(1).padEnd(7),
      q.loudnessLufs.toFixed(1).padEnd(7),
      q.reason ?? "",
    );
  } catch (err) {
    console.log(basename(f).padEnd(24), "ERROR", (err as Error).message);
  }
}
