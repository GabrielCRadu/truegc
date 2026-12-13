import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Analysis, type Criterion, type Quality, type Quest } from "@truegc/contracts";
import { parseGeminiJson, toAnalysis } from "./parse";

const quest: Quest = {
  id: "q1",
  organiserId: "o1",
  title: "t",
  description: "d",
  criteria: [
    { id: "c1", type: "phrase", description: "Says the slogan" },
    { id: "c2", type: "visual", description: "Main stage visible" },
  ] satisfies Criterion[],
  brand: null,
  createdAt: "2026-12-12T10:00:00.000Z",
};
const quality: Quality = { blackRatio: 0, blurScore: 5, loudnessLufs: -20, durationSec: 12, ok: true };

const seen = (atSec: number | null) => [{ part: "stage", evidence: "stage", atSec, seen: true }];
const output = {
  safety: { rejected: false, brandSafe: true },
  topic: { seen: "stage", level: 3 },
  criteria: [
    { id: "c1", parts: seen(3.5), confidence: 0.9 },
    { id: "c2", parts: [{ part: "stage", evidence: "none", atSec: null, seen: false }], confidence: 0.8 },
  ],
  roles: { hook: 0.8, content: 0.5, cta: 0.1 },
  bestSegment: { startSec: 2, endSec: 8 },
  summary: "Crowd shouts the slogan",
};

describe("parseGeminiJson", () => {
  it("parses plain JSON and JSON wrapped in markdown fences", () => {
    assert.deepEqual(parseGeminiJson(JSON.stringify(output)).summary, output.summary);
    assert.equal(parseGeminiJson("```json\n" + JSON.stringify(output) + "\n```").roles.hook, 0.8);
  });

  it("throws on invalid JSON and on missing fields", () => {
    assert.throws(() => parseGeminiJson("not json"), /invalid/i);
    assert.throws(() => parseGeminiJson(JSON.stringify({ ...output, summary: undefined })), /invalid/i);
  });
});

describe("toAnalysis", () => {
  const make = (o: unknown, q: Quality = quality) =>
    toAnalysis({ submissionId: "s1", quest, quality: q, output: parseGeminiJson(JSON.stringify(o)) });

  it("builds a valid Analysis with a score", () => {
    const a = make(output);
    Analysis.parse(a);
    assert.equal(a.submissionId, "s1");
    assert.equal(a.criteria.length, 2);
    assert.ok(a.score > 0 && a.score <= 100);
  });

  it("downgrades a part that has no moment in the clip", () => {
    const a = make({ ...output, criteria: [{ ...output.criteria[0], parts: seen(null) }, output.criteria[1]] });
    const c1 = a.criteria.find((c) => c.id === "c1")!;
    assert.equal(c1.passed, false);
    assert.match(c1.reason, /not seen/i);
  });

  it("drops unknown criterion ids and adds missing ones as not assessed", () => {
    const a = make({ ...output, criteria: [output.criteria[0], { ...output.criteria[1], id: "zzz" }] });
    assert.deepEqual(a.criteria.map((c) => c.id), ["c1", "c2"]);
    const c2 = a.criteria.find((c) => c.id === "c2")!;
    assert.equal(c2.passed, false);
    assert.match(c2.reason, /not assessed/i);
  });

  it("clamps confidence and roles to 0..1 and evidence into the clip", () => {
    const a = make({
      ...output,
      criteria: [{ ...output.criteria[0], confidence: 4, parts: seen(99) }, output.criteria[1]],
      roles: { hook: 2, content: -1, cta: 0.2 },
    });
    assert.equal(a.criteria[0]!.confidence, 1);
    assert.ok(a.criteria[0]!.evidenceSec! <= quality.durationSec);
    assert.deepEqual(a.roles, { hook: 1, content: 0, cta: 0.2 });
  });

  it("fits bestSegment inside the clip and fixes reversed or empty ranges", () => {
    const beyond = make({ ...output, bestSegment: { startSec: 10, endSec: 40 } });
    assert.ok(beyond.bestSegment.endSec <= 12 && beyond.bestSegment.startSec < beyond.bestSegment.endSec);
    const reversed = make({ ...output, bestSegment: { startSec: 9, endSec: 3 } });
    assert.ok(reversed.bestSegment.startSec < reversed.bestSegment.endSec);
    const empty = make({ ...output, bestSegment: { startSec: 5, endSec: 5 } });
    assert.ok(empty.bestSegment.startSec < empty.bestSegment.endSec);
  });

  it("forces brandSafe false when the clip is rejected for safety, and scores it 0", () => {
    const a = make({ ...output, safety: { rejected: true, brandSafe: true, reason: "nudity" } });
    assert.equal(a.safety.brandSafe, false);
    assert.equal(a.safety.rejected, true);
    assert.equal(a.score, 0);
  });
});

describe("parseGeminiJson leniency", () => {
  it("accepts null reasons and numbers sent as strings, keeping a null moment null", () => {
    const out = parseGeminiJson(
      JSON.stringify({
        ...output,
        safety: { rejected: false, brandSafe: true, reason: null },
        criteria: [{ id: "c1", parts: [{ part: "p", evidence: null, atSec: null, seen: false }], confidence: "0.9" }],
      }),
    );
    assert.equal(out.criteria[0]!.confidence, 0.9);
    assert.equal(out.criteria[0]!.parts[0]!.atSec, null);
    assert.equal(out.safety.reason, "");
  });
});
