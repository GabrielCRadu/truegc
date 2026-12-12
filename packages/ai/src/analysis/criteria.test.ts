import assert from "node:assert/strict";
import { test } from "node:test";
import { criteriaFromText } from "./criteria";
import { fakeGemini } from "./fake-fetch";

const one = (description: string, type = "visual") => ({ type, description });

test("assigns ids, trims, drops duplicates and keeps at most 4", async () => {
  const { options } = fakeGemini({
    criteria: [one(" A flag "), one("a flag"), one("Jumping", "action"), one("B"), one("C"), one("D")],
  });
  const result = await criteriaFromText("quest", options);
  assert.deepEqual(result.map((c) => c.id), ["c1", "c2", "c3", "c4"]);
  assert.deepEqual(result.map((c) => c.description), ["A flag", "Jumping", "B", "C"]);
});

test("retries once on an invalid answer", async () => {
  const { options, calls } = fakeGemini("not json", { criteria: [one("A flag")] });
  assert.equal((await criteriaFromText("quest", options)).length, 1);
  assert.equal(calls.length, 2);
});

test("fails after two invalid answers", async () => {
  const { options, calls } = fakeGemini({ criteria: [] }, { criteria: [one("   ")] });
  await assert.rejects(criteriaFromText("quest", options));
  assert.equal(calls.length, 2);
});

test("does not retry a quota error", async () => {
  const { options, calls } = fakeGemini(429);
  await assert.rejects(criteriaFromText("quest", options), /quota/);
  assert.equal(calls.length, 1);
});
