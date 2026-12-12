import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Analysis } from "@truegc/contracts";
import { compare, type Expected } from "./compare";

const analysis: Analysis = {
  submissionId: "s",
  quality: { blackRatio: 0, blurScore: 5, loudnessLufs: -20, durationSec: 6, ok: true },
  safety: { rejected: false, brandSafe: true },
  criteria: [
    { id: "c1", passed: true, confidence: 1, evidenceSec: 1, reason: "r" },
    { id: "c2", passed: false, confidence: 1, evidenceSec: null, reason: "r" },
  ],
  roles: { hook: 0.5, content: 0.5, cta: 0.5 },
  bestSegment: { startSec: 0, endSec: 5 },
  summary: "s",
  score: 50,
};
const expected: Expected = { quality: { ok: true }, rejected: false, brandSafe: true, passCriteria: ["c1"] };

describe("compare", () => {
  it("finds nothing when the analysis matches", () => {
    assert.deepEqual(compare(expected, analysis), []);
  });

  it("lists every difference", () => {
    const diffs = compare({ ...expected, rejected: true, brandSafe: false, passCriteria: ["c2"] }, analysis);
    assert.equal(diffs.length, 3);
    assert.match(diffs[2]!, /c1.*c2|c2.*c1/);
  });

  it("skips fields that are null", () => {
    assert.deepEqual(compare({ quality: { ok: true }, rejected: null, brandSafe: null, passCriteria: null }, analysis), []);
  });

  it("checks the quality reason and ignores the content of a gated clip", () => {
    const gated = { ...analysis, quality: { ...analysis.quality, ok: false, reason: "too dark (99% black)" } };
    const exp: Expected = { quality: { ok: false, reasonContains: "dark" }, rejected: null, brandSafe: null, passCriteria: [] };
    assert.deepEqual(compare(exp, gated), []);
    assert.match(compare({ ...exp, quality: { ok: false, reasonContains: "blur" } }, gated)[0]!, /blur/);
    assert.equal(compare(expected, gated).length, 1);
  });
});
