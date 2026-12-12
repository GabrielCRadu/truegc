import assert from "node:assert/strict";
import { test } from "node:test";
import type { Analysis, Quest } from "@truegc/contracts";
import { fakeGemini } from "./fake-fetch";
import { eligibleByScore, rankWithModel } from "./rank";

const quest: Quest = {
  id: "q", organiserId: "o", title: "T", description: "D", brand: null, createdAt: "",
  criteria: [{ id: "c1", type: "visual", description: "A flag" }],
};

function clip(submissionId: string, score: number, patch: Partial<Analysis> = {}): Analysis {
  return {
    submissionId, score,
    quality: { blackRatio: 0, blurScore: 1, loudnessLufs: -16, durationSec: 10, ok: true },
    safety: { rejected: false, brandSafe: true },
    criteria: [{ id: "c1", passed: true, confidence: 1, evidenceSec: 1, reason: "seen" }],
    roles: { hook: 0.5, content: 0.5, cta: 0.5 },
    bestSegment: { startSec: 0, endSec: 5 },
    summary: `summary ${submissionId}`,
    ...patch,
  };
}

test("drops rejected, unsafe and low quality clips, sorts by score", () => {
  const ok = clip("a", 50);
  const result = eligibleByScore([
    ok,
    clip("b", 90),
    clip("c", 99, { safety: { rejected: true, brandSafe: false } }),
    clip("d", 99, { safety: { rejected: false, brandSafe: false } }),
    clip("e", 99, { quality: { ...ok.quality, ok: false } }),
  ]);
  assert.deepEqual(result.map((a) => a.submissionId), ["b", "a"]);
});

test("uses the model order", async () => {
  const { options, calls } = fakeGemini({ order: ["clip2", "clip1"] });
  assert.deepEqual(await rankWithModel([clip("a", 90), clip("b", 50)], quest, options), ["b", "a"]);
  assert.ok(!calls[0]!.includes('"a"'), "real ids are not sent to the model");
});

test("ignores unknown and repeated names, appends what the model left out", async () => {
  const { options } = fakeGemini({ order: ["clip3", "clip9", "clip3"] });
  const clips = [clip("a", 90), clip("b", 80), clip("c", 70)];
  assert.deepEqual(await rankWithModel(clips, quest, options), ["c", "a", "b"]);
});

test("only the top 10 go to the model, the rest keep score order", async () => {
  const { options, calls } = fakeGemini({ order: ["clip10"] });
  const clips = Array.from({ length: 12 }, (_, i) => clip(`s${i}`, 100 - i));
  const result = await rankWithModel(clips, quest, options);
  assert.equal(result.length, 12);
  assert.equal(result[0], "s9");
  assert.deepEqual(result.slice(-2), ["s10", "s11"]);
  assert.ok(!calls[0]!.includes("summary s10"));
});

test("throws when the model names no known clip", async () => {
  const { options } = fakeGemini({ order: ["nope"] });
  await assert.rejects(rankWithModel([clip("a", 1), clip("b", 2)], quest, options));
});
