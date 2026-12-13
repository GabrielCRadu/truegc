import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import * as ai from "@truegc/ai";
import type { Analysis } from "@truegc/contracts";
import { createApp } from "../src/app.ts";
import { createLocalAuth } from "../src/auth.ts";
import { buildCampaignTimeline, type TimelineInput } from "../src/campaign-rules.ts";
import { createLocalFiles } from "../src/files.ts";
import { createPipeline } from "../src/pipeline.ts";
import { createMemoryStore } from "../src/store/memory.ts";

test("clip titles: the quest's by default, the organiser's own, or none", () => {
  const quest = { id: "q", title: "Quest title", said: "", role: "content" };
  const part = (id: string, caption?: string) => ({ quest, submission: { id }, url: id, startSec: 0, endSec: 2, caption });
  const timeline = buildCampaignTimeline({
    campaign: { id: "c", type: "multi", quests: [quest], settings: { primaryColor: "#000000", accentColor: "#ffffff", ctaText: "" } },
    kit: null,
    assets: new Map(),
    parts: [part("a"), part("b", "Mine"), part("c", "")],
  } as unknown as TimelineInput);
  assert.deepEqual(
    timeline.captions.map((c) => [c.text, c.startSec]),
    [["Quest title", 0], ["Mine", 2]],
  );
  assert.deepEqual(timeline.clips.map((c) => c.caption), [undefined, "Mine", ""]);
});

test("a title set on a clip survives later swaps and the render", async () => {
  const root = await mkdtemp(join(tmpdir(), "truegc-captions-"));
  const store = createMemoryStore();
  const files = createLocalFiles(root, "http://test.local");
  const good: Analysis = { submissionId: "x", quality: { blackRatio: 0, blurScore: 0, loudnessLufs: -20, durationSec: 5, ok: true }, safety: { rejected: false, brandSafe: true }, criteria: [], roles: { hook: 1, content: 1, cta: 1 }, bestSegment: { startSec: 0, endSec: 5 }, summary: "", score: 90 };
  const deps = { store, files, ai: { ...ai, analyzeClip: async () => good }, renderer: { renderCut: async () => "" } };
  const pipeline = createPipeline(deps, { clipTimeoutMs: 2000 });
  const app = createApp({ ...deps, pipeline, localFiles: files, auth: createLocalAuth() });
  const call = async (method: string, path: string, body?: unknown) => {
    const bytes = body instanceof Uint8Array;
    const res = await app.request(path.replace("http://test.local", ""), {
      method,
      headers: { "content-type": bytes ? "video/mp4" : "application/json" },
      body: body === undefined ? undefined : bytes ? body : JSON.stringify(body),
    });
    return (await res.json().catch(() => null)) as any;
  };

  const campaign = await call("POST", "/campaigns", { name: "Titles", type: "multi" });
  const quest = await call("POST", `/campaigns/${campaign.id}/quests`, { title: "Hook", role: "hook" });
  await call("POST", `/campaigns/${campaign.id}/quests`, { title: "More", role: "content" });
  await call("POST", `/campaigns/${campaign.id}/publish`);
  const sent = await call("POST", "/submissions", { questId: quest.id, attendeeId: "00000000-0000-0000-0000-000000000101" });
  await call("PUT", sent.uploadUrl, new TextEncoder().encode("clip"));
  await call("POST", `/submissions/${sent.submission.id}/done`);
  await pipeline.idle();

  const draft = await call("POST", `/campaigns/${campaign.id}/cuts`);
  const swap = (caption?: string | null) =>
    call("PUT", `/cuts/${draft.id}/parts/0`, { submissionId: sent.submission.id, ...(caption !== undefined ? { caption } : {}) });
  const texts = (cut: any) => cut.timeline.captions.map((c: any) => c.text);

  assert.deepEqual(texts(await swap("Mine")), ["Mine"]);
  assert.deepEqual(texts(await swap()), ["Mine"]);
  assert.deepEqual(texts(await swap("")), []);
  assert.deepEqual(texts(await swap(null)), ["Hook"]);
  await swap("Mine");
  assert.deepEqual(texts(await call("POST", `/cuts/${draft.id}/render`)), ["Mine"]);
  await pipeline.idle();
});
