import http from "node:http";
import type { AddressInfo } from "node:net";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { Brand } from "@truegc/contracts";
import { z } from "zod";
import { createApi, type Api, type Cut, type Quest } from "./api.ts";

export type McpOptions = {
  apiBaseUrl: string;
  pollMs?: number; // build_cut poll interval
  maxWaitMs?: number; // build_cut max wait when wait=true
};

// ---------- result helpers ----------

function ok(summary: string, data: unknown): CallToolResult {
  return {
    content: [{ type: "text", text: `${summary}\n\nJSON:\n${JSON.stringify(data, null, 2)}` }],
  };
}

function fail(err: unknown): CallToolResult {
  const msg = err instanceof Error ? err.message : String(err);
  return { isError: true, content: [{ type: "text", text: `Error: ${msg}` }] };
}

async function safe(fn: () => Promise<CallToolResult>): Promise<CallToolResult> {
  try {
    return await fn();
  } catch (err) {
    return fail(err);
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------- shaping ----------

function questView(q: Quest) {
  return {
    id: q.id,
    title: q.title,
    description: q.description,
    criteria: q.criteria.map((c) => ({ id: c.id, type: c.type, description: c.description })),
    brand: q.brand,
    createdAt: q.createdAt,
  };
}

function questLine(q: Quest) {
  const crit = q.criteria.map((c) => `    - ${c.description}`).join("\n");
  return `- ${q.title} (id ${q.id})\n  ${q.description}\n  Criteria:\n${crit || "    (none)"}`;
}

function cutView(cut: Cut) {
  const t = cut.timeline;
  return {
    id: cut.id,
    questId: cut.questId,
    status: cut.status,
    videoUrl: cut.videoUrl,
    error: cut.error,
    createdAt: cut.createdAt,
    timeline: t && {
      template: t.template,
      clips: t.clips.map((c) => ({
        submissionId: c.submissionId,
        role: c.role,
        startSec: c.startSec,
        endSec: c.endSec,
      })),
      captions: t.captions,
      brand: t.brand,
    },
  };
}

function cutSummary(cut: Cut, note?: string) {
  const lines = [`Cut ${cut.id} for quest ${cut.questId}: ${cut.status}.`];
  if (note) lines.push(note);
  if (cut.videoUrl) lines.push(`Video: ${cut.videoUrl}`);
  if (cut.error) lines.push(`Error: ${cut.error}`);
  const t = cut.timeline;
  if (t) {
    lines.push("Clips:");
    for (const c of t.clips) {
      lines.push(`  - ${c.role}: submission ${c.submissionId}, ${c.startSec}s-${c.endSec}s`);
    }
    if (t.captions.length) {
      lines.push("Captions:");
      for (const c of t.captions) lines.push(`  - ${c.startSec}s-${c.endSec}s "${c.text}"`);
    }
  }
  return lines.join("\n");
}

// ---------- MCP server ----------

export function createMcpServer(opts: McpOptions): McpServer {
  const api: Api = createApi(opts.apiBaseUrl);
  const pollMs = opts.pollMs ?? 3000;
  const maxWaitMs = opts.maxWaitMs ?? 150_000;

  const server = new McpServer({ name: "truegc", version: "0.1.0" });

  server.registerTool(
    "list_quests",
    {
      title: "List quests",
      description:
        "List all festival quests of the organiser (newest first), with their id, title, description, " +
        "the scoring criteria generated for each quest, and the brand kit. Use this first to find a questId.",
      annotations: { readOnlyHint: true },
    },
    () =>
      safe(async () => {
        const quests = await api.listQuests();
        const summary = quests.length
          ? `${quests.length} quest(s):\n${quests.map(questLine).join("\n")}`
          : "No quests yet. Use create_quest to make one.";
        return ok(summary, quests.map(questView));
      }),
  );

  server.registerTool(
    "create_quest",
    {
      title: "Create quest",
      description:
        "Create a new quest for festival attendees. Describe in plain language what attendees should film " +
        "(e.g. 'Show the crowd jumping at the main stage and shout the brand slogan'). The API turns the " +
        "description into concrete scoring criteria automatically. Optionally pass a brand kit used for the " +
        "branded video cut.",
      inputSchema: {
        title: z.string().min(1).describe("Short quest title shown to attendees"),
        description: z
          .string()
          .min(1)
          .describe("What attendees should film; criteria are generated from this text"),
        brand: Brand.optional().describe(
          "Brand kit for the cut: primaryColor and accentColor as hex (e.g. #111111), font name, " +
            "ctaText (call to action shown at the end), optional logoUrl",
        ),
      },
    },
    (args) =>
      safe(async () => {
        const quest = await api.createQuest(args);
        return ok(`Created quest:\n${questLine(quest)}`, questView(quest));
      }),
  );

  server.registerTool(
    "get_top_clips",
    {
      title: "Get top clips",
      description:
        "Show the best scored attendee clips for a quest, best first: score 0-100, whether the clip is " +
        "brand safe, an AI summary, per-criterion results with the second where the evidence appears, " +
        "the best segment, and a watch url. Also reports how many clips are still processing and which " +
        "were rejected and why.",
      inputSchema: {
        questId: z.string().min(1).describe("Quest id (from list_quests or create_quest)"),
        limit: z.number().int().min(1).max(50).default(5).describe("How many top clips to return"),
      },
      annotations: { readOnlyHint: true },
    },
    ({ questId, limit }) =>
      safe(async () => {
        const [quest, subs] = await Promise.all([
          api.getQuest(questId),
          api.listQuestSubmissions(questId),
        ]);
        const critDesc = new Map(quest.criteria.map((c) => [c.id, c.description]));
        const scored = subs
          .filter((s) => s.status === "SCORED")
          .sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
        const top = scored.slice(0, limit).map((s) => ({
          submissionId: s.id,
          score: s.score,
          brandSafe: s.brandSafe,
          summary: s.analysis?.summary ?? null,
          criteria: (s.analysis?.criteria ?? []).map((c) => ({
            id: c.id,
            description: critDesc.get(c.id) ?? null,
            passed: c.passed,
            evidenceSec: c.evidenceSec,
            reason: c.reason,
          })),
          bestSegment: s.analysis?.bestSegment ?? null,
          watchUrl: api.videoUrl(s.id),
        }));
        const processing = subs.filter((s) => s.status === "PROCESSING").length;
        const uploaded = subs.filter((s) => s.status === "UPLOADED").length;
        const rejected = subs
          .filter((s) => s.status === "REJECTED")
          .map((s) => ({ submissionId: s.id, reason: s.rejectReason ?? "no reason given" }));

        const lines = [
          `Quest "${quest.title}": ${subs.length} submission(s), ${scored.length} scored, ` +
            `${processing} processing, ${uploaded} uploading, ${rejected.length} rejected.`,
        ];
        if (top.length) {
          lines.push(`Top ${top.length}:`);
          top.forEach((c, i) => {
            const passed = c.criteria.filter((x) => x.passed).length;
            const seg = c.bestSegment ? `${c.bestSegment.startSec}s-${c.bestSegment.endSec}s` : "n/a";
            lines.push(
              `${i + 1}. ${c.submissionId} score ${c.score}${c.brandSafe === false ? " (NOT brand safe)" : ""}, ` +
                `${passed}/${c.criteria.length} criteria, best segment ${seg}\n   ${c.summary ?? ""}\n   Watch: ${c.watchUrl}`,
            );
          });
        } else {
          lines.push("No scored clips yet.");
        }
        if (rejected.length) {
          lines.push("Rejected:");
          for (const r of rejected) lines.push(`  - ${r.submissionId}: ${r.reason}`);
        }
        return ok(lines.join("\n"), {
          questId,
          counts: {
            total: subs.length,
            scored: scored.length,
            processing,
            uploaded,
            rejected: rejected.length,
          },
          topClips: top,
          rejected,
        });
      }),
  );

  server.registerTool(
    "build_cut",
    {
      title: "Build branded cut",
      description:
        "Build a branded vertical video (1080x1920, hook / content / CTA) from the best brand-safe clips of " +
        "a quest. The AI ranks clips, builds a timeline with captions and renders it. With wait=true (default) " +
        "this waits up to about 2.5 minutes for the render and returns the video url; with wait=false it " +
        "returns at once and you can check progress with get_cut.",
      inputSchema: {
        questId: z.string().min(1).describe("Quest id to build the cut for"),
        wait: z
          .boolean()
          .default(true)
          .describe("Wait for the render to finish (READY or FAILED) before returning"),
      },
    },
    ({ questId, wait }, extra) =>
      safe(async () => {
        let cut = await api.createCut(questId);
        if (!wait) {
          return ok(cutSummary(cut, "Rendering started. Call get_cut with this cut id to check progress."), cutView(cut));
        }
        const progressToken = extra._meta?.progressToken;
        const started = Date.now();
        while (cut.status === "RENDERING" && Date.now() - started < maxWaitMs) {
          if (extra.signal.aborted) break;
          await sleep(pollMs);
          cut = await api.getCut(cut.id);
          if (progressToken !== undefined) {
            await extra
              .sendNotification({
                method: "notifications/progress",
                params: {
                  progressToken,
                  progress: Math.round((Date.now() - started) / 1000),
                  total: Math.round(maxWaitMs / 1000),
                  message: `Cut ${cut.id}: ${cut.status}`,
                },
              })
              .catch(() => {});
          }
        }
        const note =
          cut.status === "RENDERING"
            ? `Still rendering after ${Math.round((Date.now() - started) / 1000)}s. Call get_cut with this cut id later.`
            : undefined;
        return ok(cutSummary(cut, note), cutView(cut));
      }),
  );

  server.registerTool(
    "get_cut",
    {
      title: "Get cut",
      description:
        "Get the status of a branded cut (RENDERING, READY, APPROVED or FAILED), its video url when ready, " +
        "and the timeline: which clips are used as hook / content / CTA, their segments, and the captions.",
      inputSchema: {
        cutId: z.string().min(1).describe("Cut id returned by build_cut"),
      },
      annotations: { readOnlyHint: true },
    },
    ({ cutId }) =>
      safe(async () => {
        const cut = await api.getCut(cutId);
        return ok(cutSummary(cut), cutView(cut));
      }),
  );

  return server;
}

// ---------- HTTP (Streamable HTTP, stateless) ----------

function setCors(res: http.ServerResponse) {
  res.setHeader("access-control-allow-origin", "*");
  res.setHeader("access-control-allow-methods", "GET, POST, DELETE, OPTIONS");
  res.setHeader("access-control-allow-headers", "*");
  res.setHeader("access-control-expose-headers", "mcp-session-id");
}

function sendJson(res: http.ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}

export function createHttpServer(opts: McpOptions): http.Server {
  return http.createServer(async (req, res) => {
    setCors(res);
    const path = (req.url ?? "/").split("?")[0];

    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }
    if (path === "/health" && req.method === "GET") {
      sendJson(res, 200, { ok: true, apiBaseUrl: opts.apiBaseUrl });
      return;
    }
    if (path !== "/mcp") {
      sendJson(res, 404, { error: "not found" });
      return;
    }
    if (req.method !== "POST") {
      // Stateless mode: no standalone SSE stream and no sessions to delete.
      sendJson(res, 405, {
        jsonrpc: "2.0",
        error: { code: -32000, message: "Method not allowed." },
        id: null,
      });
      return;
    }

    const server = createMcpServer(opts);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    res.on("close", () => {
      void transport.close();
      void server.close();
    });
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res);
    } catch (err) {
      console.error("mcp request failed", err);
      if (!res.headersSent) {
        sendJson(res, 500, {
          jsonrpc: "2.0",
          error: { code: -32603, message: "Internal server error" },
          id: null,
        });
      }
    }
  });
}

export function listen(server: http.Server, port: number): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, () => resolve((server.address() as AddressInfo).port));
  });
}
