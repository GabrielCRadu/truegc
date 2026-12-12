import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { createApi } from "../src/api.ts";
import { createHttpServer, listen } from "../src/server.ts";
import { DEMO_QUEST_ID, startMockApi } from "./mock-api.ts";

// Smoke test: mock API -> MCP server -> SDK client. Exits non-zero on failure.

function check(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`check failed: ${msg}`);
}

function textOf(r: CallToolResult): string {
  return r.content.map((c) => (c.type === "text" ? c.text : `[${c.type}]`)).join("\n");
}

function jsonOf(r: CallToolResult): any {
  const t = textOf(r);
  return JSON.parse(t.slice(t.indexOf("JSON:\n") + 6));
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PUBLIC = "https://api.public.test";

const mock = await startMockApi(0, 2000);
const http = createHttpServer({
  apiBaseUrl: mock.url,
  publicApiBaseUrl: PUBLIC,
  pollMs: 500,
  maxWaitMs: 5000,
});
const port = await listen(http, 0);
const client = new Client({ name: "truegc-smoke", version: "0.0.0" });

async function call(name: string, args: Record<string, unknown>, expectError = false) {
  const r = (await client.callTool({ name, arguments: args })) as CallToolResult;
  console.log(`\n=== ${name} ${JSON.stringify(args)}${r.isError ? " [isError]" : ""}\n${textOf(r)}`);
  check(Boolean(r.isError) === expectError, `${name} isError=${r.isError}, expected ${expectError}`);
  return r;
}

let failed = false;
try {
  await client.connect(new StreamableHTTPClientTransport(new URL(`http://localhost:${port}/mcp`)));

  const health = (await fetch(`http://localhost:${port}/health`).then((r) => r.json())) as { ok?: boolean };
  check(health.ok === true, "health ok");

  const { tools } = await client.listTools();
  const names = tools.map((t) => t.name).sort();
  console.log("tools:", names.join(", "));
  check(
    JSON.stringify(names) ===
      JSON.stringify([
        "approve_cut",
        "build_campaign_cut",
        "build_cut",
        "create_campaign",
        "create_quest",
        "get_cut",
        "get_top_clips",
        "list_campaigns",
        "list_quests",
        "render_cut",
        "swap_clip",
      ]),
    "tool list",
  );

  const quests = jsonOf(await call("list_quests", {}));
  check(quests.length === 1 && quests[0].criteria.length === 2, "one seeded quest");

  const created = jsonOf(
    await call("create_quest", {
      title: "Bar selfie",
      description: "Take a selfie at the bar holding the drink",
      brand: { primaryColor: "#000000", accentColor: "#ffcc00", font: "Inter", ctaText: "Cheers" },
    }),
  );
  check(created.id && created.criteria.length > 0, "created quest has criteria");

  const top = jsonOf(await call("get_top_clips", { questId: DEMO_QUEST_ID, limit: 2 }));
  check(top.topClips.length === 2 && top.topClips[0].score === 91, "best first");
  check(
    top.topClips[0].watchUrl === `${PUBLIC}/submissions/${top.topClips[0].submissionId}/video`,
    "watch url uses PUBLIC_API_BASE_URL",
  );
  check(top.counts.processing === 1 && top.rejected.length === 1, "counts");

  // build_cut default: no wait, returns the cut id and points to get_cut.
  let t0 = Date.now();
  const startedR = await call("build_cut", { questId: created.id });
  const started = jsonOf(startedR);
  check(started.status === "RENDERING" && UUID_RE.test(started.id), "default build_cut returns cut id");
  check(textOf(startedR).includes(`get_cut with cutId ${started.id}`), "text tells Claude to call get_cut");
  check(Date.now() - t0 < 1500, "default build_cut does not wait");

  // approve_cut before READY is refused with the API text.
  const early = await call("approve_cut", { cutId: started.id }, true);
  check(textOf(early).includes("409") && textOf(early).includes("not READY"), "approve 409 surfaced");

  // build_cut wait=true finishes within the capped wait.
  const ready = jsonOf(await call("build_cut", { questId: DEMO_QUEST_ID, wait: true }));
  check(ready.status === "READY" && ready.videoUrl && ready.timeline.clips.length > 0, "cut ready");

  // One transient getCut failure while polling does not lose the cut.
  mock.failCutGets(1);
  const flaky = jsonOf(await call("build_cut", { questId: DEMO_QUEST_ID, wait: true }));
  check(flaky.status === "READY" && UUID_RE.test(flaky.id), "transient getCut failure tolerated");

  // Every poll fails: still returns the cut id with the last known status.
  mock.failCutGets(1000);
  t0 = Date.now();
  const brokenR = await call("build_cut", { questId: DEMO_QUEST_ID, wait: true });
  mock.failCutGets(0);
  const broken = jsonOf(brokenR);
  check(broken.status === "RENDERING" && UUID_RE.test(broken.id), "cut id kept when polling fails");
  check(textOf(brokenR).includes("Last status check failed"), "last error reported");
  check(textOf(brokenR).includes(`get_cut with cutId ${broken.id}`), "points to get_cut after failed wait");
  check(Date.now() - t0 < 8000, "wait capped");

  const got = jsonOf(await call("get_cut", { cutId: ready.id }));
  check(got.status === "READY", "get_cut ready");

  const approved = jsonOf(await call("approve_cut", { cutId: ready.id }));
  check(approved.status === "APPROVED", "approve_cut on READY");
  await call("approve_cut", { cutId: ready.id }, true);

  const missing = await call("get_cut", { cutId: "00000000-0000-4000-8000-000000000000" }, true);
  check(textOf(missing).includes("cut not found"), "api error message passed through");

  // Non-uuid ids are rejected locally without calling the API.
  const before = mock.requests();
  for (const [name, args] of [
    ["get_top_clips", { questId: "quest-demo" }],
    ["build_cut", { questId: "Main stage jump" }],
  ] as const) {
    const r = await call(name, args, true);
    check(
      textOf(r).includes("questId must be a quest id (uuid); call list_quests to find it"),
      `${name} rejects non-uuid questId`,
    );
  }
  for (const name of ["get_cut", "approve_cut"]) {
    const r = await call(name, { cutId: "nope" }, true);
    check(textOf(r).includes("cutId must be a cut id (uuid)"), `${name} rejects non-uuid cutId`);
  }
  check(mock.requests() === before, "no API call for non-uuid ids");

  // Campaigns: create + publish, draft cut, swap, render, export links.
  const camp = jsonOf(
    await call("create_campaign", {
      name: "Main stage",
      type: "multi",
      quests: [
        { title: "Scream", role: "hook", said: "Lets go" },
        { title: "Dance", role: "content" },
        { title: "Wave", role: "cta" },
      ],
    }),
  );
  check(camp.stage === "FILMING" && camp.quests.length === 3, "create_campaign publishes");
  check(jsonOf(await call("list_campaigns", {})).length === 1, "list_campaigns");
  const draftR = await call("build_campaign_cut", { campaignId: camp.id });
  const draft = jsonOf(draftR);
  check(draft.status === "DRAFT" && draft.timeline.clips.length === 3, "draft cut has 3 parts");
  const pick = top.topClips[1].submissionId;
  const swapped = jsonOf(await call("swap_clip", { cutId: draft.id, partIndex: 1, submissionId: pick }));
  check(swapped.timeline.clips[1].submissionId === pick, "swap_clip");
  check(jsonOf(await call("render_cut", { cutId: draft.id })).status === "RENDERING", "render_cut");
  await new Promise((r) => setTimeout(r, 2500));
  const doneR = await call("get_cut", { cutId: draft.id });
  check(jsonOf(doneR).status === "READY", "campaign cut ready");
  check(textOf(doneR).includes(`${PUBLIC}/cuts/${draft.id}/export/resolve.zip`), "export links");
  check(textOf(await call("build_campaign_cut", { campaignId: "x" }, true)).includes("uuid"), "campaignId check");

  // Request timeout gives a clear message.
  const slowApi = createApi(mock.url, { timeoutMs: 1000 });
  mock.delayNext(2500);
  let timeoutMsg = "";
  await slowApi.listQuests().catch((err: Error) => {
    timeoutMsg = err.message;
  });
  console.log(`\n=== timeout\n${timeoutMsg}`);
  check(timeoutMsg.startsWith("API did not answer within 1s"), "timeout message");

  console.log("\nSMOKE OK");
} catch (err) {
  failed = true;
  console.error("\nSMOKE FAILED:", err);
} finally {
  await client.close().catch(() => {});
  http.close();
  http.closeAllConnections();
  mock.close();
}
process.exit(failed ? 1 : 0);
