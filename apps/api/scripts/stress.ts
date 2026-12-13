// pnpm --filter @truegc/api stress
// Hammers a throwaway API over real HTTP: memory store, placeholder analysis,
// fake renderer. Nothing live is touched. Prints what held and what did not.
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { serve } from "@hono/node-server";
import * as ai from "@truegc/ai";
import { createApp } from "../src/app.ts";
import { createLocalAuth } from "../src/auth.ts";
import { createLocalFiles } from "../src/files.ts";
import { createPipeline } from "../src/pipeline.ts";
import { createMemoryStore } from "../src/store/memory.ts";

process.env.AI_MODE = "stub";
const quiet = console.warn;
console.warn = () => {};

const PORT = 8791;
const BASE = `http://localhost:${PORT}`;
const ATTENDEE = "00000000-0000-0000-0000-000000000101";
const root = await mkdtemp(join(tmpdir(), "truegc-stress-"));
const video = join(root, "clip.mp4");
execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "testsrc2=s=1080x1920:r=30:d=3", "-f", "lavfi", "-i", "sine=d=3", "-shortest", "-pix_fmt", "yuv420p", video]);
const bytes = new Uint8Array(await readFile(video));

let renders = 0;
const store = createMemoryStore();
const files = createLocalFiles(join(root, "files"), BASE);
const renderer = {
  async renderCut() {
    renders++;
    await new Promise((r) => setTimeout(r, 500));
    const out = join(root, `render-${renders}.mp4`);
    await writeFile(out, "x");
    return out;
  },
};
const analysed = new Map<string, number>();
const counting: typeof ai.analyzeClip = (file, quest, id, opts) => {
  analysed.set(id, (analysed.get(id) ?? 0) + 1);
  return ai.analyzeClip(file, quest, id, opts);
};
const deps = { store, files, ai: { ...ai, analyzeClip: counting }, renderer };
const pipeline = createPipeline(deps, { clipTimeoutMs: 30_000 });
const app = createApp({ ...deps, pipeline, localFiles: files, auth: createLocalAuth() });
const server = serve({ fetch: app.fetch, port: PORT });

type Reply = { status: number; body: any; ms: number };
async function call(method: string, path: string, body?: unknown, raw?: string): Promise<Reply> {
  const started = performance.now();
  try {
    const res = await fetch(path.startsWith("http") ? path : BASE + path, {
      method,
      headers: { "content-type": body instanceof Uint8Array ? "video/mp4" : "application/json" },
      body: raw ?? (body === undefined ? undefined : body instanceof Uint8Array ? body : JSON.stringify(body)),
      signal: AbortSignal.timeout(120_000),
    });
    const text = await res.text();
    let json: any = text;
    try { json = JSON.parse(text); } catch {}
    return { status: res.status, body: json, ms: performance.now() - started };
  } catch (e) {
    return { status: 0, body: String((e as { cause?: { code?: string } }).cause?.code ?? e), ms: performance.now() - started };
  }
}
const times = <T>(n: number, fn: (i: number) => Promise<T>) => Promise.all(Array.from({ length: n }, (_, i) => fn(i)));
const tally = (rs: Reply[]) => JSON.stringify(rs.reduce((m: Record<number, number>, r) => ((m[r.status] = (m[r.status] ?? 0) + 1), m), {}));
const p95 = (rs: Reply[]) => Math.round(rs.map((r) => r.ms).sort((a, b) => a - b)[Math.floor(rs.length * 0.95)] ?? 0);
const report = (ok: boolean, name: string, detail: string) => console.log(`${ok ? "OK  " : "WEAK"} ${name}: ${detail}`);

// ---------- setup ----------
const camp = (await call("POST", "/campaigns", { name: "Stress", type: "single" })).body;
const quest = (await call("POST", `/campaigns/${camp.id}/quests`, { title: "Film", visible: "the stage" })).body;
await call("POST", `/campaigns/${camp.id}/publish`);
const newSub = () => call("POST", "/submissions", { questId: quest.id, attendeeId: ATTENDEE });

// 1. a crowd sends clips at once
const flows = await times(60, async () => {
  const made = await newSub();
  if (made.status !== 201) return made;
  const put = await call("PUT", made.body.uploadUrl, bytes);
  if (put.status >= 300) return put;
  return call("POST", `/submissions/${made.body.submission.id}/done`);
});
report(flows.every((r) => r.status === 202), "60 clips sent at once", `${tally(flows)}, p95 ${p95(flows)} ms`);
const t0 = performance.now();
await pipeline.idle();
const subs: any[] = (await call("GET", `/quests/${quest.id}/submissions`)).body;
const stuck = subs.filter((s) => s.status === "PROCESSING").length;
report(stuck === 0, "their analysis finishes", `${subs.length - stuck}/${subs.length} done in ${Math.round(performance.now() - t0)} ms after the last upload`);

// 2. the same clip confirmed many times (retries, double taps)
const one = (await newSub()).body;
await call("PUT", one.uploadUrl, bytes);
const dones = await times(10, () => call("POST", `/submissions/${one.submission.id}/done`));
await pipeline.idle();
const times_ = analysed.get(one.submission.id);
report(times_ === 1 && dones.every((r) => r.status < 500), "one clip confirmed 10 times at once", `analysed ${times_} time(s), ${tally(dones)}`);

// 3. out of order and nonsense
const empty = (await newSub()).body;
report((await call("POST", `/submissions/${empty.submission.id}/done`)).status === 409, "confirm without a file", "refused");
const nonsense = await Promise.all([
  call("POST", "/submissions", undefined, "{not json"),
  call("POST", "/submissions", { questId: 5 }),
  call("POST", "/submissions", { questId: "x", attendeeId: "y" }),
  call("GET", "/submissions/not-a-uuid"),
  call("GET", "/quests/00000000-0000-4000-8000-000000000000"),
  call("POST", "/campaigns", { name: "", type: "nope" }),
  call("PATCH", `/campaigns/${camp.id}`, { settings: { musicVolume: 9 } }),
  call("PUT", `/cuts/00000000-0000-4000-8000-000000000000/parts/-1`, { submissionId: "x" }),
]);
report(nonsense.every((r) => r.status >= 400 && r.status < 500), "nonsense requests", tally(nonsense));
const huge = await call("POST", "/campaigns", { name: "x".repeat(5_000_000), type: "single" });
report(huge.status >= 400 && huge.status < 500, "a 5 MB campaign name", `status ${huge.status}`);
const html = await call("POST", "/submissions", { questId: quest.id, attendeeId: ATTENDEE, contentType: "text/html" });
report(html.status >= 400, "a clip declared as text/html", `status ${html.status}`);

// 4. many phones reading. More than about 200 brand new connections in the same
// instant are refused by Windows itself on a laptop, so that is where it stops.
const reads = await times(200, (i) => call("GET", ["/campaigns?published=1", "/feed", `/users/${ATTENDEE}/profile`][i % 3]!));
report(reads.every((r) => r.status === 200), "200 reads at once", `${tally(reads)}, p95 ${p95(reads)} ms`);

// 5. organiser double clicks
const drafts = await times(8, () => call("POST", `/campaigns/${camp.id}/cuts`));
const made = new Set(drafts.filter((r) => r.status === 201).map((r) => r.body.id)).size;
report(made === 1, "build video clicked 8 times at once", `${made} drafts created`);
const cutId = drafts.find((r) => r.status === 201)!.body.id;
const before = renders;
const rendering = await times(8, () => call("POST", `/cuts/${cutId}/render`));
await pipeline.idle();
report(renders - before === 1 && rendering.every((r) => r.status < 500), "render clicked 8 times at once", `${renders - before} renders, ${tally(rendering)}`);
const approvals = await times(5, () => call("POST", `/cuts/${cutId}/approve`));
report(approvals.every((r) => r.status < 500), "approve clicked 5 times", tally(approvals));

// 6. exports are the heaviest thing a single request can ask for
const t1 = performance.now();
const exports = await times(4, async () => {
  const res = await fetch(`${BASE}/cuts/${cutId}/export/resolve.zip`, { signal: AbortSignal.timeout(300_000) });
  const size = (await res.arrayBuffer()).byteLength;
  return { status: res.status, body: size, ms: 0 } as Reply;
});
report(exports.every((r) => r.status === 200), "4 Resolve exports at once", `${tally(exports)} in ${Math.round((performance.now() - t1) / 1000)} s`);

// 7. sign-in code abuse
const codes = await times(40, () => call("POST", "/auth/code", { email: "someone@example.com" }));
report(codes.some((r) => r.status === 429), "40 sign-in codes for one address", `${tally(codes)} (limit comes from Supabase in production, not from the API)`);

// 8. anyone on the network
const open = await call("PATCH", `/campaigns/${camp.id}`, { name: "renamed by a stranger" });
report(open.status === 401 || open.status === 403, "a change with no credentials", `status ${open.status}`);

console.warn = quiet;
server.close();
await rm(root, { recursive: true, force: true }).catch(() => {});
process.exit(0);
