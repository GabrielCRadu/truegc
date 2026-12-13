import assert from "node:assert/strict";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { Analysis, type Quality, type Quest } from "@truegc/contracts";
import { createAnalyzer } from "./analyze";
import { fileCache, memoryCache } from "./cache";
import type { GeminiPort } from "./gemini-port";

const quest: Quest = {
  id: "q1",
  organiserId: "o1",
  title: "t",
  description: "d",
  criteria: [{ id: "c1", type: "visual", description: "Main stage visible" }],
  brand: null,
  createdAt: "2026-12-12T10:00:00.000Z",
};
const good: Quality = { blackRatio: 0, blurScore: 5, loudnessLufs: -20, durationSec: 12, ok: true };
const answer = JSON.stringify({
  safety: { rejected: false, brandSafe: true },
  topic: { seen: "stage", level: 3 },
  criteria: [{ id: "c1", parts: [{ part: "main stage", evidence: "stage", atSec: 2, seen: true }], confidence: 0.9 }],
  roles: { hook: 0.8, content: 0.5, cta: 0.1 },
  bestSegment: { startSec: 1, endSec: 6 },
  summary: "Stage shot",
});

/** Answers in order; the last answer repeats. One good answer serves both agents. */
function fakeGemini(...answers: string[]) {
  const calls: string[] = [];
  const port: GeminiPort = {
    model: "fake",
    async generate(_file, prompt) {
      calls.push(prompt);
      return answers[Math.min(calls.length, answers.length) - 1]!;
    },
  };
  return { port, calls };
}

describe("createAnalyzer", () => {
  let dir: string;
  let clip: string;
  before(async () => {
    dir = await mkdtemp(join(tmpdir(), "truegc-analyze-"));
    clip = join(dir, "clip.mp4");
    await writeFile(clip, "clip bytes");
  });
  after(() => rm(dir, { recursive: true, force: true }));

  const make = (port: GeminiPort, quality: Quality = good, cache = memoryCache()) =>
    createAnalyzer({ gemini: port, checkQuality: async () => quality, cache });

  it("returns a valid scored Analysis", async () => {
    const { port, calls } = fakeGemini(answer);
    const a = await make(port)(clip, quest, "s1");
    Analysis.parse(a);
    assert.equal(a.submissionId, "s1");
    assert.ok(a.score > 0);
    assert.equal(calls.length, 2);
  });

  it("never calls Gemini for a clip that fails the quality gate", async () => {
    const { port, calls } = fakeGemini(answer);
    const a = await make(port, { ...good, ok: false, reason: "too dark" })(clip, quest, "s1");
    Analysis.parse(a);
    assert.equal(calls.length, 0);
    assert.equal(a.score, 0);
    assert.equal(a.quality.reason, "too dark");
    assert.equal(a.safety.brandSafe, false);
    assert.equal(a.criteria[0]!.passed, false);
  });

  it("does not ask the Criteria agent about a rejected clip", async () => {
    const rejected = JSON.stringify({ safety: { rejected: true, brandSafe: false, reason: "weapon" } });
    const { port, calls } = fakeGemini(rejected);
    const a = await make(port)(clip, quest, "s1");
    Analysis.parse(a);
    assert.equal(calls.length, 1);
    assert.equal(a.safety.rejected, true);
    assert.equal(a.score, 0);
    assert.equal(a.criteria[0]!.passed, false);
  });

  it("retries once on invalid output", async () => {
    const { port, calls } = fakeGemini("not json", answer);
    const a = await make(port)(clip, quest, "s1");
    assert.equal(calls.length, 3);
    assert.ok(a.score > 0);
  });

  it("throws after a second invalid output and caches nothing", async () => {
    const { port, calls } = fakeGemini("not json");
    const analyze = make(port);
    await assert.rejects(analyze(clip, quest, "s1"), /invalid Gemini output/);
    await assert.rejects(analyze(clip, quest, "s1"), /invalid Gemini output/);
    assert.equal(calls.length, 4);
  });

  it("does not retry when the port itself fails", async () => {
    let calls = 0;
    const port: GeminiPort = {
      model: "fake",
      async generate() {
        calls++;
        throw new Error("network down");
      },
    };
    await assert.rejects(make(port)(clip, quest, "s1"), /network down/);
    assert.equal(calls, 1);
  });

  it("reuses the cached answer for the same file and quest, with the new submission id", async () => {
    const { port, calls } = fakeGemini(answer);
    const analyze = make(port);
    await analyze(clip, quest, "s1");
    const second = await analyze(clip, quest, "s2");
    assert.equal(calls.length, 2);
    assert.equal(second.submissionId, "s2");
  });

  it("calls again when the file or the criteria change", async () => {
    const { port, calls } = fakeGemini(answer);
    const analyze = make(port);
    const other = join(dir, "other.mp4");
    await writeFile(other, "different bytes");
    await analyze(clip, quest, "s1");
    await analyze(other, quest, "s2");
    await analyze(clip, { ...quest, criteria: [{ id: "c1", type: "action", description: "Jumps" }] }, "s3");
    // The Safety prompt does not list criteria, so s3 reuses its answer.
    assert.equal(calls.length, 5);
  });

  it("keeps the file cache across analyzers and ignores a corrupt entry", async () => {
    const cacheDir = join(dir, "cache");
    const first = fakeGemini(answer);
    await make(first.port, good, fileCache(cacheDir))(clip, quest, "s1");
    const second = fakeGemini(answer);
    await make(second.port, good, fileCache(cacheDir))(clip, quest, "s1");
    assert.equal(second.calls.length, 0);

    for (const f of await readdir(cacheDir)) await writeFile(join(cacheDir, f), "{broken");
    await make(second.port, good, fileCache(cacheDir))(clip, quest, "s1");
    assert.equal(second.calls.length, 2);
  });
});
