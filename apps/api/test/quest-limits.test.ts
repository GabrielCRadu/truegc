import { test } from "node:test";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as ai from "@truegc/ai";
import { createApp } from "../src/app.ts";
import { createLocalAuth } from "../src/auth.ts";
import { createLocalFiles } from "../src/files.ts";
import { createPipeline } from "../src/pipeline.ts";
import { createMemoryStore } from "../src/store/memory.ts";
import assert from "node:assert/strict";
import { closingTime, isClosed, placeHolders, RESERVATION_MS, unusableReason } from "../src/quest-limits.ts";
import type { Analysis } from "@truegc/contracts";

const at = (msAgo: number) => new Date(Date.now() - msAgo).toISOString();

test("places: one per person, rejected and stale reservations give theirs back", () => {
  const held = placeHolders([
    { attendeeId: "a", status: "SCORED", createdAt: at(0) },
    { attendeeId: "a", status: "UPLOADED", createdAt: at(0) },
    { attendeeId: "b", status: "REJECTED", createdAt: at(0) },
    { attendeeId: "c", status: "UPLOADED", createdAt: at(RESERVATION_MS + 1000) },
    { attendeeId: "d", status: "PROCESSING", createdAt: at(0) },
  ]);
  assert.deepEqual([...held].sort(), ["a", "d"]);
});

test("time window", () => {
  assert.equal(closingTime(null), null);
  assert.equal(isClosed({ closesAt: null }), false);
  assert.equal(isClosed({ closesAt: closingTime(30) }), false);
  assert.equal(isClosed({ closesAt: at(1000) }), true);
});

test("unusable clips", () => {
  const good = { quality: { ok: true }, safety: { rejected: false, brandSafe: true }, score: 80, summary: "" } as Analysis;
  assert.equal(unusableReason(good), null);
  assert.match(unusableReason({ ...good, score: 10 })!, /not usable/);
  assert.match(unusableReason({ ...good, quality: { ...good.quality, ok: false, reason: "too shaky" } })!, /too shaky/);
});

test("a limited quest fills up, frees the place of an unusable clip, then closes", async () => {
  const root = await mkdtemp(join(tmpdir(), "truegc-limits-"));
  const store = createMemoryStore();
  const files = createLocalFiles(root, "http://test.local");
  const unusable = { submissionId: "x", quality: { blackRatio: 0, blurScore: 0, loudnessLufs: -20, durationSec: 5, ok: false, reason: "too shaky" }, safety: { rejected: false, brandSafe: true }, criteria: [], roles: { hook: 1, content: 1, cta: 1 }, bestSegment: { startSec: 0, endSec: 5 }, summary: "", score: 0 };
  const deps = { store, files, ai: { ...ai, analyzeClip: async () => unusable as Analysis }, renderer: { renderCut: async () => "" } };
  const pipeline = createPipeline(deps, { clipTimeoutMs: 2000 });
  const app = createApp({ ...deps, pipeline, localFiles: files, auth: createLocalAuth() });
  const call = async (method: string, path: string, body?: unknown) => {
    const bytes = body instanceof Uint8Array;
    const res = await app.request(path.replace("http://test.local", ""), {
      method,
      headers: { "content-type": bytes ? "video/mp4" : "application/json" },
      body: body === undefined ? undefined : bytes ? body : JSON.stringify(body),
    });
    return { status: res.status, body: (await res.json().catch(() => null)) as any };
  };
  const A = "00000000-0000-0000-0000-000000000101";
  const B = "00000000-0000-0000-0000-000000000102";

  const campaign = (await call("POST", "/campaigns", { name: "Limits", type: "multi" })).body;
  assert.equal((await call("POST", `/campaigns/${campaign.id}/quests`, { title: "Short", role: "hook", durationMin: 10 })).status, 400);
  const quest = (await call("POST", `/campaigns/${campaign.id}/quests`, { title: "Hook", role: "hook", durationMin: 30, spots: 1 })).body;
  await call("POST", `/campaigns/${campaign.id}/quests`, { title: "More", role: "content" });
  await call("POST", `/campaigns/${campaign.id}/publish`);
  assert.ok((await call("GET", `/quests/${quest.id}`)).body.closesAt);

  const first = await call("POST", "/submissions", { questId: quest.id, attendeeId: A });
  assert.equal(first.status, 201);
  assert.equal((await call("GET", `/quests/${quest.id}`)).body.taken, 1);
  const refused = await call("POST", "/submissions", { questId: quest.id, attendeeId: B });
  assert.equal(refused.status, 409);
  assert.match(refused.body.error, /full/);

  await call("PUT", first.body.uploadUrl, new TextEncoder().encode("clip"));
  assert.equal((await call("POST", `/submissions/${first.body.submission.id}/done`)).status, 202);
  await pipeline.idle();
  const after = (await call("GET", `/submissions/${first.body.submission.id}`)).body;
  assert.equal(after.status, "REJECTED");
  assert.equal(after.fileDeleted, true);
  assert.equal(await files.exists(after.storagePath), false);
  assert.equal((await call("GET", `/quests/${quest.id}`)).body.taken, 0);
  assert.equal((await call("POST", "/submissions", { questId: quest.id, attendeeId: B })).status, 201);

  await store.updateQuest(quest.id, { closesAt: at(1000) });
  const late = await call("POST", "/submissions", { questId: quest.id, attendeeId: A });
  assert.equal(late.status, 409);
  assert.match(late.body.error, /closed/);
});
