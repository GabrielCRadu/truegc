// Checkpoint 2: seed -> process fixture clips -> build cut -> mp4 in storage.
// Runs the API in-process on a free port (stop any other API first, or both
// will process the same clips) and drives it over HTTP.
//
// Usage: pnpm e2e                  (from the repo root)
//        pnpm e2e -- --skip-upload  (skip the phone-style upload step)
//        pnpm e2e -- --clips DIR

import { spawnSync } from "node:child_process";
import type { AddressInfo } from "node:net";
import { serve } from "@hono/node-server";
import type { Cut, Submission } from "@truegc/contracts";
import { createApp } from "../src/app.ts";
import { depsFromEnv } from "../src/deps.ts";
import { createPipeline } from "../src/pipeline.ts";

const QUEST_ID = "00000000-0000-0000-0000-000000001001";
const t0 = Date.now();
const log = (msg: string) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] ${msg}`);

// 1. Seed (resets seeded clips to PROCESSING)
log("seeding");
const seedArgs = ["tsx", "--env-file=../../.env", "scripts/seed.ts", "--reset", ...process.argv.slice(2)];
const seed = spawnSync("npx", seedArgs, { stdio: "inherit", shell: true, cwd: import.meta.dirname + "/.." });
if (seed.status !== 0) throw new Error("seed failed");

// 2. API in-process
const deps = depsFromEnv();
if (deps.store.kind !== "supabase") throw new Error("e2e needs SUPABASE_* keys in .env");
const pipeline = createPipeline(deps);
const app = createApp({ ...deps, pipeline });
const server = serve({ fetch: app.fetch, port: 0 });
await new Promise((r) => server.once("listening", r));
const base = `http://localhost:${(server.address() as AddressInfo).port}`;
const api = async <T>(method: string, path: string): Promise<T> => {
  const res = await fetch(base + path, { method });
  const body = await res.json();
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${JSON.stringify(body)}`);
  return body as T;
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

try {
  // 3. Process clips
  const r = await pipeline.recover({ cuts: false });
  log(`processing ${r.submissions} clips`);
  let subs: Submission[] = [];
  for (;;) {
    subs = await api<Submission[]>("GET", `/quests/${QUEST_ID}/submissions`);
    if (!subs.some((s) => s.status === "PROCESSING")) break;
    await sleep(3000);
  }
  for (const s of subs) {
    log(`  ${s.status.padEnd(8)} score=${s.score ?? "-"} brandSafe=${s.brandSafe ?? "-"} ${s.storagePath} ${s.rejectReason ?? ""}`);
  }
  if (!subs.some((s) => s.status === "SCORED")) throw new Error("no clip got SCORED");

  // 3b. Phone upload path: signed url PUT -> /done -> scored
  if (!process.argv.includes("--skip-upload")) {
    const clip = subs.find((s) => s.status === "SCORED")!;
    log("phone-style upload of one clip (signed url PUT)");
    const bytes = await (await fetch(await deps.files.playbackUrl(clip.storagePath, 600))).arrayBuffer();
    const created = await fetch(base + "/submissions", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ questId: QUEST_ID, attendeeId: "00000000-0000-0000-0000-000000000103" }),
    }).then((r) => r.json() as Promise<{ submission: Submission; uploadUrl: string }>);
    const put = await fetch(created.uploadUrl, {
      method: "PUT",
      headers: { "content-type": "video/mp4" },
      body: bytes,
    });
    if (!put.ok) throw new Error(`signed url PUT -> ${put.status} ${await put.text()}`);
    await api("POST", `/submissions/${created.submission.id}/done`);
    let s = created.submission;
    while (s.status === "UPLOADED" || s.status === "PROCESSING") {
      await sleep(3000);
      s = await api<Submission>("GET", `/submissions/${s.id}`);
    }
    log(`  uploaded clip ${s.id} -> ${s.status} score=${s.score ?? "-"} ${s.rejectReason ?? ""}`);
    if (s.status !== "SCORED") throw new Error("uploaded clip was not SCORED");
  }

  // 4. Build cut
  log("building cut");
  let cut = await api<Cut>("POST", `/quests/${QUEST_ID}/cuts`);
  while (cut.status === "RENDERING") {
    await sleep(3000);
    cut = await api<Cut>("GET", `/cuts/${cut.id}`);
  }
  if (cut.status !== "READY" || !cut.videoUrl) throw new Error(`cut ${cut.status}: ${cut.error}`);
  for (const c of cut.timeline?.clips ?? []) {
    log(`  ${c.role.padEnd(7)} ${c.submissionId} ${c.startSec}-${c.endSec}s`);
  }

  // 5. The mp4 is in storage
  const head = await fetch(cut.videoUrl, { method: "HEAD" });
  if (!head.ok) throw new Error(`video url ${head.status}`);
  log(`READY ${cut.videoUrl} (${head.headers.get("content-length")} bytes)`);
  log("E2E OK");
} finally {
  server.close();
}
process.exit(0);
