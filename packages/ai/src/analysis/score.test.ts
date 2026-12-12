import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { CriterionResult, Quality } from "@truegc/contracts";
import { computeScore } from "./score";

const goodQuality: Quality = { blackRatio: 0, blurScore: 5, loudnessLufs: -20, durationSec: 10, ok: true };
const crit = (id: string, passed: boolean): CriterionResult => ({
  id,
  passed,
  confidence: 0.9,
  evidenceSec: passed ? 1 : null,
  reason: "r",
});
const roles = (hook: number) => ({ hook, content: 0.5, cta: 0.5 });

describe("computeScore", () => {
  it("gives the maximum for all criteria passed, clean quality and a perfect hook", () => {
    assert.equal(computeScore({ criteria: [crit("a", true), crit("b", true)], quality: goodQuality, roles: roles(1) }), 100);
  });

  it("weights criteria 60, quality 20, hook 20", () => {
    const half = computeScore({ criteria: [crit("a", true), crit("b", false)], quality: goodQuality, roles: roles(0) });
    assert.equal(half, 30 + 20 + 0);
    const noneButHook = computeScore({ criteria: [crit("a", false)], quality: goodQuality, roles: roles(1) });
    assert.equal(noneButHook, 0 + 20 + 20);
  });

  it("uses a neutral half share when the quest has no criteria", () => {
    assert.equal(computeScore({ criteria: [], quality: goodQuality, roles: roles(0) }), 30 + 20);
  });

  it("lowers the quality part for blur in the soft band, never below zero", () => {
    const soft = computeScore({ criteria: [crit("a", true)], quality: { ...goodQuality, blurScore: 25 }, roles: roles(0) });
    const sharp = computeScore({ criteria: [crit("a", true)], quality: goodQuality, roles: roles(0) });
    assert.ok(soft < sharp);
    const awful = computeScore({ criteria: [crit("a", false)], quality: { ...goodQuality, blurScore: 500, loudnessLufs: -70 }, roles: roles(0) });
    assert.ok(awful >= 0);
  });

  it("takes a few points off a silent clip", () => {
    const loud = computeScore({ criteria: [crit("a", true)], quality: goodQuality, roles: roles(0) });
    const silent = computeScore({ criteria: [crit("a", true)], quality: { ...goodQuality, loudnessLufs: -70 }, roles: roles(0) });
    assert.ok(silent < loud);
    assert.ok(loud - silent <= 5);
  });

  it("is 0 when the quality gate failed and returns an integer in 0..100", () => {
    assert.equal(computeScore({ criteria: [crit("a", true)], quality: { ...goodQuality, ok: false }, roles: roles(1) }), 0);
    const s = computeScore({ criteria: [crit("a", true), crit("b", false), crit("c", true)], quality: goodQuality, roles: roles(0.37) });
    assert.ok(Number.isInteger(s) && s >= 0 && s <= 100);
  });
});
