// Full flow against the in-memory store, local files, the packages/ai
// functions and a fake renderer: quest -> upload -> scored -> cut -> approve.

import { test } from "node:test";
import assert from "node:assert/strict";
import { copyFile, mkdtemp, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import * as ai from "@truegc/ai";
import { unzipSync, strFromU8 } from "fflate";
import type { Analysis, Cut, Quest, Submission } from "@truegc/contracts";
import { createApp } from "../src/app.ts";
import { createLocalFiles } from "../src/files.ts";
import { createPipeline } from "../src/pipeline.ts";
import { createMemoryStore } from "../src/store/memory.ts";
import { createLocalAuth } from "../src/auth.ts";
import type { Ai, Renderer } from "../src/ports.ts";
import { buildFcpxml } from "../src/export.ts";

const BASE = "http://test.local";
const ATTENDEE = "00000000-0000-0000-0000-000000000101";

// The test clips are not real video: copy them instead of running ffmpeg.
const fakeMedia = {
  forEditing: async (src: string, dest: string) => (await copyFile(src, dest), 10),
  duration: async () => 1.5,
};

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
  const app = createApp({ ...deps, pipeline, localFiles: files, auth: createLocalAuth(), media: fakeMedia });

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

  return { app, call, pipeline, createQuest, upload, root };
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

test("campaign: multi-cut draft -> swap -> render -> approve -> feed + profile", async () => {
  const { app, call, pipeline, upload } = await setup();

  // Brand kit + an uploaded song
  const up = await call<{ uploadUrl: string; url: string }>("POST", "/uploads", {
    kind: "song",
    fileName: "Summer Anthem.mp3",
    contentType: "audio/mpeg",
  });
  assert.equal(up.status, 200);
  assert.equal((await call("PUT", up.body.uploadUrl, new TextEncoder().encode("mp3"))).status, 200);
  const song = await call<{ id: string }>("POST", "/brand-kit/assets", { kind: "song", name: "Anthem", url: up.body.url });
  assert.equal(song.status, 201);
  const kit = await call("PUT", "/brand-kit", { primaryColor: "#112233", logoUrl: "http://x/logo.png" });
  assert.equal(kit.body.primaryColor, "#112233");
  assert.equal((await call("GET", "/brand-kit")).body.assets.length, 1);

  const camp = await call<any>("POST", "/campaigns", { name: "Main stage", type: "multi" });
  assert.equal(camp.status, 201);
  assert.equal(camp.body.stage, "DRAFT");
  assert.equal(camp.body.settings.primaryColor, "#112233");
  const cid = camp.body.id;
  assert.equal((await call("PATCH", `/campaigns/${cid}`, { settings: { songAssetId: song.body.id } })).status, 200);
  assert.equal((await call("PATCH", `/campaigns/${cid}`, { settings: { songAssetId: cid } })).status, 400);

  // Quests: role is required, one hook and one cta only
  assert.equal((await call("POST", `/campaigns/${cid}/quests`, { title: "x" })).status, 400);
  const hook = (await call<Quest>("POST", `/campaigns/${cid}/quests`, { title: "Scream", role: "hook", said: "Lets go" })).body;
  assert.equal(hook.status, "DRAFT");
  assert.ok(hook.criteria.some((c) => c.type === "phrase"));
  assert.equal((await call("POST", `/campaigns/${cid}/quests`, { title: "Again", role: "hook" })).status, 409);
  const content = (await call<Quest>("POST", `/campaigns/${cid}/quests`, { title: "Dance", role: "content", visible: "the stage" })).body;
  const cta = (await call<Quest>("POST", `/campaigns/${cid}/quests`, { title: "Wave", role: "cta", vibe: "happy" })).body;
  assert.equal((await call("PATCH", `/quests/${cta.id}`, { said: "See you" })).body.said, "See you");

  // Draft quests take no uploads
  const early = await call("POST", "/submissions", { questId: hook.id, attendeeId: ATTENDEE });
  assert.equal(early.status, 409);

  const pub = await call<any>("POST", `/campaigns/${cid}/publish`);
  assert.equal(pub.status, 200, JSON.stringify(pub.body));
  assert.equal(pub.body.stage, "FILMING");
  assert.equal((await call("PATCH", `/quests/${cta.id}`, { said: "No" })).status, 409);
  assert.equal((await call<any[]>("GET", "/campaigns?published=1")).body.length, 1);

  const h1 = await upload(hook.id, "h1");
  const c1 = await upload(content.id, "c1");
  const c2 = await upload(content.id, "c2");
  await upload(cta.id, "t1");
  await pipeline.idle();

  const draft = await call<Cut>("POST", `/campaigns/${cid}/cuts`);
  assert.equal(draft.status, 201, JSON.stringify(draft.body));
  assert.equal(draft.body.status, "DRAFT");
  const clips = draft.body.timeline!.clips;
  assert.deepEqual(clips.map((x) => x.role), ["hook", "content", "cta"]);
  assert.equal(clips[0]!.submissionId, h1);
  assert.ok(draft.body.timeline!.music?.url.endsWith(".mp3"));

  // Swap the content clip; a clip from another quest is refused
  const other = clips[1]!.submissionId === c1 ? c2 : c1;
  assert.equal((await call("PUT", `/cuts/${draft.body.id}/parts/1`, { submissionId: h1 })).status, 409);
  assert.equal((await call("PUT", `/cuts/${draft.body.id}/parts/9`, { submissionId: other })).status, 404);
  const swapped = await call<Cut>("PUT", `/cuts/${draft.body.id}/parts/1`, { submissionId: other });
  assert.equal(swapped.status, 200, JSON.stringify(swapped.body));
  assert.equal(swapped.body.timeline!.clips[1]!.submissionId, other);

  const rendering = await call<Cut>("POST", `/cuts/${draft.body.id}/render`);
  assert.equal(rendering.status, 202);
  await pipeline.idle();
  const ready = (await call<Cut>("GET", `/cuts/${draft.body.id}`)).body;
  assert.equal(ready.status, "READY", ready.error ?? "");
  assert.ok(ready.videoUrl?.includes(`/renders/${cid}/`));

  // Exports: raw clips and a Resolve project
  const zipOf = async (kind: string) => {
    const res = await app.request(`/cuts/${ready.id}/export/${kind}`);
    assert.equal(res.status, 200);
    return unzipSync(new Uint8Array(await res.arrayBuffer()));
  };
  const raw = await zipOf("raw.zip");
  assert.equal(Object.keys(raw).filter((n) => n.startsWith("clips/")).length, 3);
  const resolve = await zipOf("resolve.zip");
  const fcp = Object.keys(resolve).find((n) => n.endsWith(".fcpxml"))!;
  const xml = strFromU8(resolve[fcp]!);
  assert.equal(xml.match(/<asset-clip ref="r\d/g)?.length, 3);
  // Media sits beside the XML and every reference points at a file in the zip.
  const sources = [...xml.matchAll(/ src="([^"]+)"/g)].map((m) => m[1]!);
  assert.equal(sources.length, 3);
  for (const src of sources) assert.ok(!src.includes("/") && resolve[src], `${src} is at the root of the zip`);
  assert.ok(resolve["captions.srt"]);
  assert.equal((await call("GET", `/cuts/${ready.id}/export/x.zip`)).status, 404);

  assert.equal((await call<Cut>("POST", `/cuts/${ready.id}/approve`)).body.status, "APPROVED");
  assert.equal((await call<any>("GET", `/campaigns/${cid}`)).body.stage, "READY");

  const feed = (await call<any[]>("GET", "/feed")).body;
  assert.equal(feed.length, 1);
  assert.equal(feed[0].cutId, ready.id);
  assert.equal(feed[0].creators.length, 1);

  const profile = (await call<any>("GET", `/users/${ATTENDEE}/profile`)).body;
  assert.equal(profile.videos.length, 4);
  assert.equal(profile.videos.filter((v: any) => v.state === "IN_FEED").length, 3);
});

test("campaign: hook and content are enough, content is required", async () => {
  const { call } = await setup();
  const cid = (await call<any>("POST", "/campaigns", { name: "Duo", type: "multi" })).body.id;
  await call("POST", `/campaigns/${cid}/quests`, { title: "Open", role: "hook" });
  assert.equal((await call("POST", `/campaigns/${cid}/publish`)).status, 409);
  await call("POST", `/campaigns/${cid}/quests`, { title: "Middle", role: "content" });
  assert.equal((await call("POST", `/campaigns/${cid}/publish`)).status, 200);
});

test("campaign: single video has one quest and a single template", async () => {
  const { call, pipeline, upload } = await setup();
  const cid = (await call<any>("POST", "/campaigns", { name: "Solo", type: "single" })).body.id;
  assert.equal((await call("POST", `/campaigns/${cid}/publish`)).status, 409);
  const q = (await call<Quest>("POST", `/campaigns/${cid}/quests`, { title: "Selfie", role: "hook" })).body;
  assert.equal(q.role, null);
  assert.equal((await call("POST", `/campaigns/${cid}/quests`, { title: "Two" })).status, 409);
  assert.equal((await call("POST", `/campaigns/${cid}/publish`)).status, 200);
  await upload(q.id, "a");
  await upload(q.id, "b");
  await pipeline.idle();
  const draft = (await call<Cut>("POST", `/campaigns/${cid}/cuts`)).body;
  assert.equal(draft.timeline!.template, "single");
  assert.equal(draft.timeline!.clips.length, 1);
});

test("terms: served per language, 404 for an unknown one", async () => {
  const { call } = await setup();
  const ok = await call<{ version: string; points: string[] }>("GET", "/terms?lang=ro");
  assert.equal(ok.status, 200);
  assert.ok(ok.body.version && ok.body.points.length > 0);
  assert.equal((await call("GET", "/terms?lang=xx")).status, 404);
});

test("sign-in: code creates one account per email, only with the current terms", async () => {
  const { call } = await setup();
  assert.equal((await call("POST", "/auth/code", { email: "not-an-email" })).status, 400);
  assert.equal((await call("POST", "/auth/code", { email: "a@b.ro" })).status, 204);
  const body = { email: "A@b.ro", code: "000000", name: "Ana", termsVersion: "test" };
  assert.equal((await call("POST", "/auth/verify", { ...body, code: "111111" })).status, 400);
  assert.equal((await call("POST", "/auth/verify", { ...body, termsVersion: "old" })).status, 409);
  const first = await call<{ id: string; role: string }>("POST", "/auth/verify", body);
  assert.equal(first.status, 200);
  assert.equal(first.body.role, "attendee");
  const again = await call<{ id: string }>("POST", "/auth/verify", { ...body, email: "a@b.ro" });
  assert.equal(again.body.id, first.body.id);
  assert.equal((await call("POST", "/auth/consent", { userId: first.body.id, termsVersion: "test" })).status, 204);
});

test("editor agent: style source is the campaign's, the edit survives a render", async () => {
  const seen: any[] = [];
  const { call, pipeline, upload } = await setup({
    async editCreatively(input) {
      seen.push(input);
      return {
        timeline: { ...input.timeline, edit: { layers: [], fonts: [], notes: "done" } },
        notes: "done",
        usage: { turns: 1, inputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 0 },
      };
    },
  });
  const cid = (await call<any>("POST", "/campaigns", { name: "Solo", type: "single" })).body.id;
  const q = (await call<Quest>("POST", `/campaigns/${cid}/quests`, { title: "Selfie" })).body;
  await call("POST", `/campaigns/${cid}/publish`);
  await upload(q.id, "a");
  await pipeline.idle();
  const draft = (await call<Cut>("POST", `/campaigns/${cid}/cuts`)).body;
  const run = async () => {
    let job = (await call<any>("POST", `/cuts/${draft.id}/edit`, {})).body;
    while (job.status === "RUNNING") {
      await new Promise((r) => setTimeout(r, 10));
      job = (await call<any>("GET", `/edits/${job.id}`)).body;
    }
    return job;
  };

  await call("PATCH", `/campaigns/${cid}`, { settings: { brandSource: "manual" } });
  const missing = await run();
  assert.equal(missing.status, "FAILED");
  assert.match(missing.error, /brand manual/);
  assert.equal(seen.length, 0);

  await call("PATCH", `/campaigns/${cid}`, { settings: { brandSource: "template" } });
  const done = await run();
  assert.equal(done.status, "DONE", done.error);
  assert.equal(seen[0].manual, undefined);
  assert.equal(seen[0].campaign, "Solo");
  await pipeline.idle();
  const made = (await call<Cut>("GET", `/cuts/${done.cutId}`)).body;
  assert.equal(made.status, "READY", made.error ?? "");
  assert.equal(made.timeline!.edit!.notes, "done");
  await call("POST", `/cuts/${done.cutId}/render`);
  await pipeline.idle();
  assert.equal((await call<Cut>("GET", `/cuts/${done.cutId}`)).body.timeline!.edit!.notes, "done");
});

test("thumbnail: the organiser's upload is stored on the cut and survives a render", async () => {
  const { call, pipeline, upload } = await setup();
  const cid = (await call<any>("POST", "/campaigns", { name: "Solo", type: "single" })).body.id;
  const q = (await call<Quest>("POST", `/campaigns/${cid}/quests`, { title: "Selfie" })).body;
  await call("POST", `/campaigns/${cid}/publish`);
  await upload(q.id, "a");
  await pipeline.idle();
  const draft = (await call<Cut>("POST", `/campaigns/${cid}/cuts`)).body;
  const set = await call<Cut>("POST", `/cuts/${draft.id}/thumbnail`, { url: "https://example.org/t.jpg" });
  assert.deepEqual(set.body.timeline!.thumbnail, { url: "https://example.org/t.jpg", source: "upload" });
  await call("POST", `/cuts/${draft.id}/render`);
  await pipeline.idle();
  assert.equal((await call<Cut>("GET", `/cuts/${draft.id}`)).body.timeline!.thumbnail?.source, "upload");
});

test("resolve export: a song shorter than the video is not declared longer than it is", () => {
  const clip = { file: "01.mp4", name: "01", role: "hook", startSec: 0, endSec: 10, sourceDurationSec: 10 };
  const xml = buildFcpxml("x", [clip], { file: "music.mp3", volume: 0.5, durationSec: 1.5 });
  assert.match(xml, /<asset id="rm" name="music" start="0s" duration="45\/30s"/);
  assert.match(xml, /lane="-1" offset="0s" name="music" start="0s" duration="45\/30s"/);
});

test("resolve export: captions can sit in the timeline as titles", () => {
  const clip = (n: number) => ({ file: `0${n}.mp4`, name: `0${n}`, role: "hook", startSec: 1, endSec: 9, sourceDurationSec: 10 });
  const captions = [
    { text: "Sala & plină", startSec: 0, endSec: 8 },
    { text: "Vino", startSec: 8, endSec: 20 },
  ];
  assert.ok(!buildFcpxml("x", [clip(1), clip(2)]).includes("<title"));
  const xml = buildFcpxml("x", [clip(1), clip(2)], undefined, captions);
  assert.equal(xml.match(/<effect id="rt" name="Basic Title"/g)?.length, 1);
  assert.equal(xml.match(/<title ref="rt"/g)?.length, 2);
  // Each title hangs on the clip under it, timed in that clip's own time (in point 1 s = 30).
  assert.match(xml, /<title ref="rt" lane="1" offset="30\/30s" name="caption 1" start="0s" duration="240\/30s">/);
  assert.match(xml, /<title ref="rt" lane="1" offset="30\/30s" name="caption 2" start="0s" duration="240\/30s">/);
  assert.match(xml, />Sala &amp; plină<\/text-style>/);
});

test("abuse: oversized bodies and non-video uploads are refused", async () => {
  const { call, createQuest } = await setup();
  const quest = await createQuest();
  const huge = await call("POST", "/quests", { title: "x".repeat(2_000_000), description: "d" });
  assert.equal(huge.status, 413);
  const html = await call("POST", "/submissions", { questId: quest.id, attendeeId: ATTENDEE, contentType: "text/html" });
  assert.equal(html.status, 400);
});

test("a double click on build video makes one draft", async () => {
  const { call, upload, pipeline } = await setup();
  const camp = (await call("POST", "/campaigns", { name: "Twice", type: "single" })).body;
  const quest = (await call("POST", `/campaigns/${camp.id}/quests`, { title: "Film", visible: "the stage" })).body;
  await call("POST", `/campaigns/${camp.id}/publish`);
  await upload(quest.id, "a");
  await pipeline.idle();
  const drafts = await Promise.all([1, 2, 3].map(() => call<Cut>("POST", `/campaigns/${camp.id}/cuts`)));
  assert.equal(new Set(drafts.map((d) => d.body.id)).size, 1);
  assert.equal((await call<Cut>("POST", `/campaigns/${camp.id}/cuts`)).body.id, drafts[0]!.body.id, "and one click later");
});
