import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { CriterionResult, Quality } from "@truegc/contracts";
import { computeScore } from "./score";

const good: Quality = { blackRatio: 0, blurScore: 6, loudnessLufs: -20, durationSec: 10, ok: true, shakeScore: 0.5 };
const crit = (passed: boolean): CriterionResult => ({ id: "c", passed, confidence: 0.9, evidenceSec: passed ? 1 : null, reason: "r" });
const roles = (hook: number) => ({ hook, content: 0.5, cta: 0.5 });
const score = (over: Partial<Parameters<typeof computeScore>[0]>) =>
  computeScore({ criteria: [crit(true)], quality: good, roles: roles(0.8), topic: 3, ...over });

describe("computeScore", () => {
  it("lowers, without rejecting, a clip on topic that misses something", () => {
    // Half of what was asked: above the line for a video, below any complete clip.
    assert.equal(score({ criteria: [crit(false)], done: 0.5 }), 65);
    assert.equal(score({ criteria: [crit(false)], done: 0 }), 50);
    assert.equal(score({ criteria: [crit(true), crit(false)] }), 65);
    assert.ok(score({ criteria: [crit(false)], done: 0.99 }) <= 80);
  });
  it("keeps a clip near the bottom when the words asked for were not said", () => {
    assert.equal(score({ criteria: [crit(false)], done: 0.9, wordsMissed: true }), 55);
  });
  it("cannot be bought with hook when the clip is about something else", () => {
    assert.equal(score({ criteria: [crit(false)], topic: 1, roles: roles(1), done: 0.5 }), 15);
  });
  it("keeps an off-topic clip at 15", () => {
    assert.equal(score({ topic: 1 }), 15);
  });
  it("puts a passing clip between 50 and 100 by steadiness, sharpness, sound and hook", () => {
    assert.equal(score({}), 97);
    assert.equal(score({ quality: { ...good, shakeScore: 10, blurScore: 14, loudnessLufs: -70 }, roles: roles(0) }), 50);
  });
  it("is 0 when the quality gate failed", () => {
    assert.equal(score({ quality: { ...good, ok: false } }), 0);
  });
});
