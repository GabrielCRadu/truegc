// Campaign flow end to end with the REAL renderer, in-memory store and local
// files (no Supabase, no Gemini unless AI_MODE=real is set):
// brand kit + song + whoosh -> multi campaign -> fixture clips -> draft cut ->
// swap -> render -> approve -> feed -> exports. Prints where the outputs are.
//
//   pnpm --filter @truegc/api campaign-e2e [--transition slide|fade|zoom|cut]

import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { serve } from "@hono/node-server";
import * as ai from "@truegc/ai";
import { unzipSync, strFromU8 } from "fflate";
import { createApp } from "../src/app.ts";
import { createRealRenderer } from "../src/deps.ts";
import { createLocalFiles } from "../src/files.ts";
import { createPipeline } from "../src/pipeline.ts";
import { createMemoryStore } from "../src/store/memory.ts";

const FIXTURES = resolve(import.meta.dirname, "../../../fixtures/clips");
const CLIPS = ["IMG_8043.mp4", "13138648_1080_1920_50fps.mp4", "IMG_8043.mp4", "13138648_1080_1920_50fps.mp4"];
const ATTENDEES = ["00000000-0000-0000-0000-000000000101", "00000000-0000-0000-0000-000000000102"];
const transition = process.argv.includes("--transition")
  ? process.argv[process.argv.indexOf("--transition") + 1]
  : "slide";

const root = await mkdtemp(join(tmpdir(), "truegc-campaign-e2e-"));
const server = serve({ fetch: (r) => app.fetch(r), port: 0 });
await new Promise((r) => server.once("listening", r));
const port = (server.address() as { port: number }).port;
const BASE = `http://localhost:${port}`;

const store = createMemoryStore();
const files = createLocalFiles(root, BASE);
const deps = { store, files, ai, renderer: createRealRenderer() };
const pipeline = createPipeline(deps);
const app = createApp({ ...deps, pipeline, localFiles: files });

async function call<T = any>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(BASE + path, {
    method,
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${text}`);
  return text ? JSON.parse(text) : (null as T);
}

const step = (s: string) => console.log(`\n== ${s}`);
const t0 = Date.now();

try {
  step("brand kit: song + transition sound (generated with ffmpeg)");
  const song = join(root, "song.mp3");
  const whoosh = join(root, "whoosh.mp3");
  execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "sine=frequency=220:duration=40", "-af", "volume=0.6", "-y", song]);
  execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "anoisesrc=d=0.5:c=pink", "-af", "afade=t=out:d=0.5", "-y", whoosh]);
  const asset = async (kind: string, path: string, name: string) => {
    const up = await call<{ uploadUrl: string; url: string }>("POST", "/uploads", {
      kind,
      fileName: name,
      contentType: "audio/mpeg",
    });
    const put = await fetch(up.uploadUrl, { method: "PUT", body: await readFile(path), headers: { "content-type": "audio/mpeg" } });
    if (!put.ok) throw new Error(`upload ${name}: ${put.status}`);
    return call<{ id: string }>("POST", "/brand-kit/assets", { kind, name, url: up.url });
  };
  const songAsset = await asset("song", song, "song.mp3");
  const soundAsset = await asset("sound", whoosh, "whoosh.mp3");
  await call("PUT", "/brand-kit", { primaryColor: "#1F3AFF", accentColor: "#FF7A1A" });

  step("campaign + quests + publish");
  const campaign = await call("POST", "/campaigns", { name: "Main stage e2e", type: "multi" });
  await call("PATCH", `/campaigns/${campaign.id}`, {
    settings: { songAssetId: songAsset.id, transition, transitionSoundAssetId: soundAsset.id, ctaText: "See you there" },
  });
  const hook = await call("POST", `/campaigns/${campaign.id}/quests`, { title: "Make some noise", role: "hook", said: "Lets go" });
  const content = await call("POST", `/campaigns/${campaign.id}/quests`, { title: "Show the crowd", role: "content", visible: "the crowd" });
  const cta = await call("POST", `/campaigns/${campaign.id}/quests`, { title: "See you there", role: "cta", said: "See you" });
  await call("POST", `/campaigns/${campaign.id}/publish`);

  step("upload fixture clips (phone style)");
  const quests = [hook, content, content, cta];
  for (const [i, q] of quests.entries()) {
    const r = await call("POST", "/submissions", { questId: q.id, attendeeId: ATTENDEES[i % 2] });
    const put = await fetch(r.uploadUrl, { method: "PUT", body: await readFile(join(FIXTURES, CLIPS[i]!)), headers: { "content-type": "video/mp4" } });
    if (!put.ok) throw new Error(`upload clip: ${put.status}`);
    await call("POST", `/submissions/${r.submission.id}/done`);
  }
  await pipeline.idle();
  const subs = await call<any[]>("GET", `/quests/${content.id}/submissions`);
  console.log("content clips:", subs.map((s) => `${s.status} ${s.score ?? ""} ${s.rejectReason ?? ""}`).join(" | "));

  step("draft cut, swap content to the other clip, render");
  const draft = await call("POST", `/campaigns/${campaign.id}/cuts`);
  console.log("parts:", draft.timeline.clips.map((c: any) => `${c.role} ${c.startSec}-${c.endSec}`).join(", "));
  const contentIndex = draft.timeline.clips.findIndex((c: any) => c.role === "content");
  const other = subs.find((s) => s.status === "SCORED" && s.id !== draft.timeline.clips[contentIndex].submissionId);
  if (other) await call("PUT", `/cuts/${draft.id}/parts/${contentIndex}`, { submissionId: other.id });
  await call("POST", `/cuts/${draft.id}/render`);
  const tr = Date.now();
  await pipeline.idle();
  const cut = await call("GET", `/cuts/${draft.id}`);
  console.log(`render ${cut.status} in ${Math.round((Date.now() - tr) / 1000)}s`, cut.error ?? "");
  if (cut.status !== "READY") throw new Error("render failed");

  const out = join(root, "cut.mp4");
  await writeFile(out, new Uint8Array(await (await fetch(cut.videoUrl)).arrayBuffer()));
  console.log(
    execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_name,width,height,r_frame_rate:format=duration", "-of", "compact", out]).toString(),
  );

  step("approve -> feed + exports");
  await call("POST", `/cuts/${cut.id}/approve`);
  const feed = await call<any[]>("GET", "/feed");
  console.log("feed:", feed.map((f) => `${f.campaignName} by ${f.creators.map((c: any) => c.name).join(", ")}`));
  for (const kind of ["raw.zip", "resolve.zip"]) {
    const buf = new Uint8Array(await (await fetch(`${BASE}/cuts/${cut.id}/export/${kind}`)).arrayBuffer());
    await writeFile(join(root, kind), buf);
    const z = unzipSync(buf);
    console.log(kind, Object.keys(z).map((n) => `${n} (${z[n]!.length} B)`).join(", "));
    const fcp = Object.keys(z).find((n) => n.endsWith(".fcpxml"));
    if (fcp) await writeFile(join(root, "project.fcpxml"), strFromU8(z[fcp]!));
  }
  try {
    execFileSync("xmllint", ["--noout", join(root, "project.fcpxml")]);
    console.log("fcpxml well-formed (xmllint)");
  } catch {
    console.log("xmllint not available or failed; see project.fcpxml");
  }
  console.log(`\nE2E OK in ${Math.round((Date.now() - t0) / 1000)}s. Outputs: ${root}`);
} catch (e) {
  console.error("\nE2E FAILED:", e);
  process.exitCode = 1;
} finally {
  server.close();
}
