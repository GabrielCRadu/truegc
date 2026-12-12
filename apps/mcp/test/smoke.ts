import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { createHttpServer, listen } from "../src/server.ts";
import { startMockApi } from "./mock-api.ts";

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

const mock = await startMockApi(0, 2000);
const http = createHttpServer({ apiBaseUrl: mock.url, pollMs: 1000, maxWaitMs: 20_000 });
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
      JSON.stringify(["build_cut", "create_quest", "get_cut", "get_top_clips", "list_quests"]),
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

  const top = jsonOf(await call("get_top_clips", { questId: "quest-demo", limit: 2 }));
  check(top.topClips.length === 2 && top.topClips[0].score === 91, "best first");
  check(top.topClips[0].watchUrl.endsWith(`/submissions/${top.topClips[0].submissionId}/video`), "watch url");
  check(top.counts.processing === 1 && top.rejected.length === 1, "counts");

  const cut = jsonOf(await call("build_cut", { questId: "quest-demo" }));
  check(cut.status === "READY" && cut.videoUrl && cut.timeline.clips.length > 0, "cut ready");

  const pending = jsonOf(await call("build_cut", { questId: created.id, wait: false }));
  check(pending.status === "RENDERING", "cut rendering");

  const got = jsonOf(await call("get_cut", { cutId: cut.id }));
  check(got.status === "READY", "get_cut ready");

  const missing = await call("get_cut", { cutId: "nope" }, true);
  check(textOf(missing).includes("cut not found"), "api error message passed through");

  await call("get_top_clips", { questId: "nope" }, true);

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
