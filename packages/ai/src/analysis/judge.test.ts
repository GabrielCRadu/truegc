import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Quality, Quest } from "@truegc/contracts";
import { parseGeminiJson, toAnalysis } from "./parse";

const quest: Quest = {
  id: "q", organiserId: "o", title: "t", description: "d", brand: null, createdAt: "2026-12-12T10:00:00.000Z",
  criteria: [
    { id: "c1", type: "visual", description: "The entrance with banners" },
    { id: "c2", type: "phrase", description: 'Says "hai la noi" out loud' },
  ],
};
const quality: Quality = { blackRatio: 0, blurScore: 6, loudnessLufs: -20, durationSec: 10, ok: true, shakeScore: 1 };
const part = (seen: boolean) => ({ part: "banners", evidence: "banner on the left", atSec: seen ? 2 : null, seen });
const output = (parts: object[], confidence = 0.9) =>
  parseGeminiJson(JSON.stringify({
    safety: { rejected: false, brandSafe: true },
    topic: { seen: "x", level: 3 },
    criteria: [
      { id: "c1", parts, confidence },
      { id: "c2", parts: [part(true)], confidence: 1 },
    ],
    roles: { hook: 0.5, content: 0.5, cta: 0.5 },
    bestSegment: { startSec: 0, endSec: 5 },
    summary: "s",
  }));
const judge = (parts: object[], said: string, confidence?: number) =>
  toAnalysis({ submissionId: "s", quest, quality, output: output(parts, confidence), transcript: { segments: [{ startSec: 1, text: said }] } });

describe("judging", () => {
  it("passes a criterion only when every part is seen with confidence", () => {
    assert.equal(judge([part(true), part(true)], "hai la noi").criteria[0]!.passed, true);
    assert.equal(judge([part(true), part(false)], "hai la noi").criteria[0]!.passed, false);
    assert.equal(judge([], "hai la noi").criteria[0]!.passed, false);
    assert.equal(judge([part(true)], "hai la noi", 0.4).criteria[0]!.passed, false);
  });
  it("lets the transcript alone decide a phrase criterion", () => {
    const a = judge([part(true)], "ce faceti");
    assert.equal(a.criteria[1]!.passed, false);
    assert.match(a.criteria[1]!.reason, /ce faceti/);
    assert.ok(a.score >= 50 && a.score <= 55, `score ${a.score}`);
    assert.equal(a.transcript, "ce faceti");
  });
});

describe("a covered lens", () => {
  const run = (lensCovered: boolean, shakeScore = 1) =>
    toAnalysis({
      submissionId: "s",
      quest,
      quality: { ...quality, shakeScore },
      output: { ...output([part(true)]), lensCovered },
      transcript: { segments: [{ startSec: 1, text: "hai la noi" }] },
    });

  it("lowers the score but keeps a good clip in the running", () => {
    const [clean, covered] = [run(false), run(true)];
    assert.equal(covered.quality.ok, true);
    assert.equal(covered.quality.lensCovered, true);
    assert.match(covered.quality.reason!, /lens/);
    assert.equal(covered.score, clean.score - 30);
    assert.equal(run(true, 10).score, 50);
  });
});
