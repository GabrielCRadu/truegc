import type { Analysis } from "@truegc/contracts";
import { z } from "zod";

export const Expected = z.object({
  quality: z.object({ ok: z.boolean(), reasonContains: z.string().optional() }),
  rejected: z.boolean().nullable(),
  brandSafe: z.boolean().nullable(),
  passCriteria: z.array(z.string()).nullable(),
});
export type Expected = z.infer<typeof Expected>;

/** Differences between what we expected and what we got; empty = the clip passes. null = not checked. */
export function compare(expected: Expected, got: Analysis): string[] {
  const { ok, reason = "" } = got.quality;
  if (ok !== expected.quality.ok) return [`quality.ok ${ok}, expected ${expected.quality.ok} ${reason}`.trim()];
  if (!ok) {
    const want = expected.quality.reasonContains;
    return want && !reason.includes(want) ? [`quality reason "${reason}" does not mention "${want}"`] : [];
  }

  const diffs: string[] = [];
  for (const key of ["rejected", "brandSafe"] as const) {
    if (expected[key] !== null && got.safety[key] !== expected[key]) {
      diffs.push(`${key} ${got.safety[key]}, expected ${expected[key]} ${got.safety.reason ?? ""}`.trim());
    }
  }
  if (expected.passCriteria) {
    const passed = got.criteria.filter((c) => c.passed).map((c) => c.id).sort();
    const want = [...expected.passCriteria].sort();
    if (passed.join() !== want.join()) diffs.push(`passed [${passed.join(", ")}], expected [${want.join(", ")}]`);
  }
  return diffs;
}
