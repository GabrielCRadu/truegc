import assert from "node:assert/strict";
import { test } from "node:test";
import { suggestQuest } from "../src/saved.ts";

const MIN = 60_000;
const at = (ms: number) => new Date(ms).toISOString();
const video = (questId: string, ms: number) => ({ submission: { questId, createdAt: at(ms) } });

test("a kept clip belongs to the first sending that followed its recording", () => {
  const sent = [video("later", 30 * MIN), video("mine", 12 * MIN), video("before", 1 * MIN)];
  assert.equal(suggestQuest(10 * MIN, sent), "mine");
});

test("no guess when nothing was sent soon after", () => {
  assert.equal(suggestQuest(10 * MIN, [video("old", 2 * MIN), video("much later", 60 * MIN)]), null);
  assert.equal(suggestQuest(10 * MIN, []), null);
});
