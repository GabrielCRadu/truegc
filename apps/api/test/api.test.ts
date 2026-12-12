// Full flow against the in-memory store, local files, the packages/ai
// functions and a fake renderer: quest -> upload -> scored -> cut -> approve.

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import * as ai from "@truegc/ai";
import type { Analysis, Cut, Quest, Submission } from "@truegc/contracts";
import { createApp } from "../src/app.ts";
import { createLocalFiles } from "../src/files.ts";
import { createPipeline } from "../src/pipeline.ts";
import { createMemoryStore } from "../src/store/memory.ts";
import type { Ai, Renderer } from "../src/ports.ts";

const BASE = "http://test.local";
const ATTENDEE = "00000000-0000-0000-0000-000000000101";

interface SetupOpts {
  renderer?: Renderer;
  pipeline?: Parameters<typeof createPipeline>[1];
}

async function setup(aiOverride: Partial<Ai> = {}, o: SetupOpts = {}) {
  const root = await mkdtemp(join(tmpdir(), "truegc-test-"));
  const store = createMemoryStore();
  const files = createLocalFiles(root, BASE);
  const renderer: Renderer = o.renderer ?? {
    async renderCut(timeline) {
      const out = join(root, `render-${Date.now()}.mp4`);
      await writeFile(out, JSON.stringify(timeline));
      return out;
    },
  };
  const deps = { store, files, ai: { ...ai, ...aiOverride }, renderer };
  const pipeline = createPipeline(deps, { clipTimeoutMs: 2000, ...o.pipeline });
  const app = createApp({ ...deps, pipeline, localFiles: files });

  const call = async <T = any>(method: string, path: string, body?: unknown) => {
    const res = await app.request(path.replace(BASE, ""), {
      method,
      headers: body instanceof Uint8Array ? { "content-type": "video/mp4" } : { "content-type": "application/json" },
      body: body === undefined ? undefined : body instanceof Uint8Array ? body : JSON.stringify(body),
    });
    const text = await res.text();
    let json: any = null;
    try { json = JSON.parse(text); } catch {}
    return { status: res.status, body: json as T, headers: res.headers };
  };

  const createQuest = async () =>
    (await call<Quest>("POST", "/quests", { title: "Dance", description: "Dance at the main stage" })).body;

  const upload = async (questId: string, name: string) => {
    const r = await call<{ submission: Submission; uploadUrl: string }>("POST", "/submissions", {
      questId,
      attendeeId: ATTENDEE,
    });
    assert.equal(r.status, 201);
    const put = await call("PUT", r.body.uploadUrl, new TextEncoder().encode(`fake video ${name}`));
    assert.equal(put.status, 200);
    const done = await call<Submission>("POST", `/submissions/${r.body.submission.id}/done`);
    assert.equal(done.status, 202);
    assert.equal(done.body.status, "PROCESSING");
    return r.body.submission.id;
  };

  return { call, pipeline, createQuest, upload, root };
}

test("quest -> upload -> scored -> cut -> approve", async () => {
  const { call, pipeline, createQuest, upload } = await setup();

  assert.deepEqual((await call("GET", "/health")).body, { ok: true, store: "memory" });
  assert.equal((await call("GET", "/users?role=attendee")).body.length, 3);

  const quest = await createQuest();
  assert.ok(quest.criteria.length > 0);
  assert.equal(quest.brand, null);

  const brand = { primaryColor: "#000000", accentColor: "#ffcc00", font: "Inter", ctaText: "Go" };
  const withBrand = await call<Quest>("PUT", `/quests/${quest.id}/brand`, brand);
  assert.deepEqual(withBrand.body.brand, brand);

  const ids = [await upload(quest.id, "a"), await upload(quest.id, "b"), await upload(quest.id, "c")];
  await pipeline.idle();

  const subs = (await call<Submission[]>("GET", `/quests/${quest.id}/submissions`)).body;
  assert.equal(subs.length, 3);
  assert.ok(subs.every((s) => s.status === "SCORED" && s.analysis && s.score !== null));
  assert.ok(subs[0]!.score! >= subs[1]!.score! && subs[1]!.score! >= subs[2]!.score!);

  // Re-done is a conflict
  assert.equal((await call("POST", `/submissions/${ids[0]}/done`)).status, 409);

  // Video redirect + local range serving
  const video = await call("GET", `/submissions/${ids[0]}/video`);
  assert.equal(video.status, 302);
  const location = video.headers.get("location") ?? "";
  assert.ok(location.startsWith(`${BASE}/local-files/uploads/`));
  const part = await call("GET", location.replace(BASE, ""));
  assert.equal(part.status, 200);

  const mine = (await call<Submission[]>("GET", `/submissions?attendeeId=${ATTENDEE}`)).body;
  assert.equal(mine.length, 3);

  // Cut
  const started = await call<Cut>("POST", `/quests/${quest.id}/cuts`);
  assert.equal(started.status, 202);
  assert.equal(started.body.status, "RENDERING");
  assert.equal((await call("POST", `/cuts/${started.body.id}/approve`)).status, 409);
  await pipeline.idle();

  const cut = (await call<Cut>("GET", `/cuts/${started.body.id}`)).body;
  assert.equal(cut.status, "READY", cut.error ?? "");
  assert.ok(cut.videoUrl?.startsWith(`${BASE}/local-files/renders/`));
  assert.equal(cut.timeline?.clips[0]?.role, "hook");
  assert.deepEqual(cut.timeline?.brand, brand);

  const approved = await call<Cut>("POST", `/cuts/${cut.id}/approve`);
  assert.equal(approved.body.status, "APPROVED");
  assert.equal((await call<Cut[]>("GET", `/quests/${quest.id}/cuts`)).body.length, 1);
});

test("quality and safety rejections keep the analysis", async () => {
  let n = 0;
  const { call, pipeline, createQuest, upload } = await setup({
    async analyzeClip(file, quest, id): Promise<Analysis> {
      const a = await ai.analyzeClip(file, quest, id);
      n++;
      if (n === 1) return { ...a, quality: { ...a.quality, ok: false, reason: "too dark" } };
      return { ...a, safety: { rejected: true, brandSafe: false, reason: "nudity" } };
    },
  });
  const quest = await createQuest();
  const a = await upload(quest.id, "dark");
  await pipeline.idle();
  const b = await upload(quest.id, "unsafe");
  await pipeline.idle();

  const sa = (await call<Submission>("GET", `/submissions/${a}`)).body;
  assert.equal(sa.status, "REJECTED");
  assert.equal(sa.rejectReason, "quality: too dark");
  assert.ok(sa.analysis);
  const sb = (await call<Submission>("GET", `/submissions/${b}`)).body;
  assert.equal(sb.rejectReason, "safety: nudity");

  // No eligible clips -> cut FAILED with a reason
  const cut = (await call<Cut>("POST", `/quests/${quest.id}/cuts`)).body;
  await pipeline.idle();
  const failed = (await call<Cut>("GET", `/cuts/${cut.id}`)).body;
  assert.equal(failed.status, "FAILED");
  assert.match(failed.error ?? "", /no scored clips/);
});

test("errors and timeouts -> REJECTED processing error", async () => {
  const { call, pipeline, createQuest, upload } = await setup({
    async analyzeClip() {
      await new Promise((r) => setTimeout(r, 5000));
      throw new Error("never");
    },
  });
  const quest = await createQuest();
  const id = await upload(quest.id, "slow");
  await pipeline.idle();
  const s = (await call<Submission>("GET", `/submissions/${id}`)).body;
  assert.equal(s.status, "REJECTED");
  assert.equal(s.rejectReason, "processing error");
});

test("bad input -> 400, unknown ids -> 404", async () => {
  const { call } = await setup();
  const bad = await call("POST", "/quests", { title: "" });
  assert.equal(bad.status, 400);
  assert.equal(bad.body.error, "invalid body");
  assert.equal((await call("GET", "/quests/nope")).status, 404);
  assert.equal((await call("GET", "/cuts/nope")).status, 404);
  assert.equal((await call("GET", "/nope")).status, 404);
});

test("done before upload -> 409, stays UPLOADED", async () => {
  const { call, createQuest } = await setup();
  const quest = await createQuest();
  const r = await call("POST", "/submissions", { questId: quest.id, attendeeId: ATTENDEE });
  const id = r.body.submission.id;
  const done = await call("POST", `/submissions/${id}/done`);
  assert.equal(done.status, 409);
  assert.match(done.body.error, /not uploaded/);
  assert.equal((await call("GET", `/submissions/${id}`)).body.status, "UPLOADED");
});

test("bad ids and organiser header", async () => {
  const { call } = await setup();
  assert.equal((await call("GET", "/submissions/undefined")).status, 404);
  assert.equal((await call("GET", "/quests/123")).status, 404);
  assert.deepEqual((await call("GET", "/submissions?attendeeId=x")).body, []);
  assert.equal((await call("POST", "/quests", { title: "t", description: "d" })).status, 201);
});

test("double build cut returns the running cut", async () => {
  const { call, pipeline, createQuest, upload } = await setup();
  const quest = await createQuest();
  await upload(quest.id, "a");
  await pipeline.idle();
  const a = (await call<Cut>("POST", `/quests/${quest.id}/cuts`)).body;
  const b = (await call<Cut>("POST", `/quests/${quest.id}/cuts`)).body;
  assert.equal(a.id, b.id);
  await pipeline.idle();
  assert.equal((await call<Cut[]>("GET", `/quests/${quest.id}/cuts`)).body.length, 1);
});

test("timed-out render stays FAILED even if it finishes later", async () => {
  let root = "";
  const s = await setup(
    {},
    {
      pipeline: { renderTimeoutMs: 300 },
      renderer: {
        async renderCut() {
          await new Promise((r) => setTimeout(r, 800)); // ignores the abort signal
          const out = join(root, "late.mp4");
          await writeFile(out, "x");
          return out;
        },
      },
    },
  );
  root = s.root;
  const quest = await s.createQuest();
  await s.upload(quest.id, "a");
  await s.pipeline.idle();
  const cut = (await s.call<Cut>("POST", `/quests/${quest.id}/cuts`)).body;
  await s.pipeline.idle();
  await new Promise((r) => setTimeout(r, 1000));
  const after = (await s.call<Cut>("GET", `/cuts/${cut.id}`)).body;
  assert.equal(after.status, "FAILED");
  assert.match(after.error ?? "", /timed out/);
});

test("WORKER=off: done only marks PROCESSING", async () => {
  const { call, pipeline, createQuest, upload } = await setup({}, { pipeline: { enabled: false } });
  const quest = await createQuest();
  const id = await upload(quest.id, "a");
  await pipeline.idle();
  assert.equal((await call<Submission>("GET", `/submissions/${id}`)).body.status, "PROCESSING");
});

test("local files: bucket allowlist blocks traversal", async () => {
  const { call } = await setup();
  const bad = await call("PUT", "/local-files/..%2F..%2Fevil/x.txt", new TextEncoder().encode("x"));
  assert.equal(bad.status, 404);
});
