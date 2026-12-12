import http from "node:http";
import type { AddressInfo } from "node:net";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { Brand } from "@truegc/contracts";
import { z } from "zod";
import { createApi, type Api, type Campaign, type Cut, type Quest } from "./api.ts";

export type McpOptions = {
  apiBaseUrl: string;
  publicApiBaseUrl?: string; // base for links shown to the user; defaults to apiBaseUrl
  apiTimeoutMs?: number; // per API request timeout (default 20 s)
  pollMs?: number; // build_cut poll interval
  maxWaitMs?: number; // build_cut max wait when wait=true (capped at MAX_WAIT_CAP_MS)
};

// MCP clients time out a tool call after 60 s (SDK DEFAULT_REQUEST_TIMEOUT_MSEC),
// so build_cut never blocks longer than this. A render takes about 3 minutes.
const MAX_WAIT_CAP_MS = 45_000;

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

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function invalidQuestId(questId: string): CallToolResult | null {
  return UUID_RE.test(questId)
    ? null
    : fail(new Error("questId must be a quest id (uuid); call list_quests to find it"));
}

function invalidCutId(cutId: string): CallToolResult | null {
  return UUID_RE.test(cutId)
    ? null
    : fail(new Error("cutId must be a cut id (uuid) as returned by build_cut"));
}

const errMsg = (err: unknown) => (err instanceof Error ? err.message : String(err));

const checkLater = (cutId: string) =>
  `Renders take about 3 minutes. Call get_cut with cutId ${cutId} to check progress ` +
  "(do not call build_cut again, that starts a second render).";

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
    campaignId: cut.campaignId ?? null,
    status: cut.status,
    videoUrl: cut.videoUrl,
    error: cut.error,
    createdAt: cut.createdAt,
    timeline: t && {
      template: t.template,
      clips: t.clips.map((c, index) => ({
        index,
        questId: c.questId ?? null,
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

function cutSummary(cut: Cut, note?: string, api?: Api) {
  const owner = cut.campaignId ? `campaign ${cut.campaignId}` : `quest ${cut.questId}`;
  const lines = [`Cut ${cut.id} for ${owner}: ${cut.status}.`];
  if (note) lines.push(note);
  if (cut.videoUrl) lines.push(`Video: ${cut.videoUrl}`);
  if (api && cut.timeline && (cut.status === "READY" || cut.status === "APPROVED")) {
    lines.push(`Raw clips zip: ${api.exportUrl(cut.id, "raw.zip")}`);
    lines.push(`DaVinci Resolve project zip: ${api.exportUrl(cut.id, "resolve.zip")}`);
  }
  if (cut.error) lines.push(`Error: ${cut.error}`);
  const t = cut.timeline;
  if (t) {
    lines.push("Clips:");
    for (const [i, c] of t.clips.entries()) {
      lines.push(`  ${i}. ${c.role}: submission ${c.submissionId}, ${c.startSec}s-${c.endSec}s`);
    }
    if (t.captions.length) {
      lines.push("Captions:");
      for (const c of t.captions) lines.push(`  - ${c.startSec}s-${c.endSec}s "${c.text}"`);
    }
  }
  return lines.join("\n");
}

function campaignView(c: Campaign) {
  return {
    id: c.id,
    name: c.name,
    type: c.type,
    stage: c.stage,
    quests: c.quests.map((q) => ({ id: q.id, title: q.title, role: q.role ?? null, status: q.status ?? null })),
    createdAt: c.createdAt,
  };
}

function campaignLine(c: Campaign) {
  const qs = c.quests
    .map((q) => `    - ${q.role ?? "quest"}: ${q.title} (id ${q.id}, ${q.status ?? "PUBLISHED"})`)
    .join("\n");
  return `- ${c.name} (id ${c.id}), ${c.type}, ${c.stage}\n${qs || "    (no quests)"}`;
}

// ---------- MCP server ----------

export function createMcpServer(opts: McpOptions): McpServer {
  const api: Api = createApi(opts.apiBaseUrl, {
    publicBaseUrl: opts.publicApiBaseUrl,
    timeoutMs: opts.apiTimeoutMs,
  });
  const pollMs = opts.pollMs ?? 3000;
  const maxWaitMs = Math.min(opts.maxWaitMs ?? MAX_WAIT_CAP_MS, MAX_WAIT_CAP_MS);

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
        questId: z.string().min(1).describe("Quest id, a uuid (from list_quests or create_quest)"),
        limit: z.number().int().min(1).max(50).default(5).describe("How many top clips to return"),
      },
      annotations: { readOnlyHint: true },
    },
    ({ questId, limit }) =>
      safe(async () => {
        const bad = invalidQuestId(questId);
        if (bad) return bad;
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
        "Start rendering a branded vertical video (1080x1920, hook / content / CTA) from the best brand-safe " +
        "clips of a quest. The AI ranks clips, builds a timeline with captions and renders it; this takes " +
        "about 3 minutes. Returns at once with the cut id (status RENDERING). Then call get_cut with that " +
        "cut id to check progress until READY (video url set) or FAILED. Do not call build_cut again to " +
        "check progress: every call starts a new render. wait=true waits at most 45 s before returning.",
      inputSchema: {
        questId: z.string().min(1).describe("Quest id (uuid) to build the cut for"),
        wait: z
          .boolean()
          .default(false)
          .describe("Wait up to 45 s for the render before returning (default false)"),
      },
    },
    ({ questId, wait }, extra) =>
      safe(async () => {
        const bad = invalidQuestId(questId);
        if (bad) return bad;
        let cut = await api.createCut(questId);
        if (!wait || cut.status !== "RENDERING") {
          const note = cut.status === "RENDERING" ? `Rendering started. ${checkLater(cut.id)}` : undefined;
          return ok(cutSummary(cut, note, api), cutView(cut));
        }
        const progressToken = extra._meta?.progressToken;
        const started = Date.now();
        let lastError: string | undefined;
        while (cut.status === "RENDERING" && Date.now() - started < maxWaitMs) {
          if (extra.signal.aborted) break;
          await sleep(Math.min(pollMs, Math.max(0, maxWaitMs - (Date.now() - started))));
          try {
            cut = await api.getCut(cut.id);
            lastError = undefined;
          } catch (err) {
            // Keep polling; never lose the cut id because of one failed request.
            lastError = errMsg(err);
          }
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
        const notes: string[] = [];
        if (cut.status === "RENDERING") {
          notes.push(`Still rendering after ${Math.round((Date.now() - started) / 1000)}s. ${checkLater(cut.id)}`);
        }
        if (lastError) notes.push(`Last status check failed (status shown is the last known one): ${lastError}`);
        return ok(cutSummary(cut, notes.join("\n") || undefined, api), cutView(cut));
      }),
  );

  server.registerTool(
    "get_cut",
    {
      title: "Get cut",
      description:
        "Get the status of a branded cut (RENDERING, READY, APPROVED or FAILED), its video url when ready, " +
        "and the timeline: which clips are used as hook / content / CTA, their segments, and the captions. " +
        "Use this to follow a render started by build_cut (renders take about 3 minutes).",
      inputSchema: {
        cutId: z.string().min(1).describe("Cut id (uuid) returned by build_cut"),
      },
      annotations: { readOnlyHint: true },
    },
    ({ cutId }) =>
      safe(async () => {
        const bad = invalidCutId(cutId);
        if (bad) return bad;
        const cut = await api.getCut(cutId);
        const note = cut.status === "RENDERING" ? checkLater(cut.id) : undefined;
        return ok(cutSummary(cut, note, api), cutView(cut));
      }),
  );

  server.registerTool(
    "approve_cut",
    {
      title: "Approve cut",
      description:
        "Approve a finished branded cut so it can be published. Only works when the cut is READY " +
        "(check with get_cut); otherwise the API refuses with the reason.",
      inputSchema: {
        cutId: z.string().min(1).describe("Cut id (uuid) returned by build_cut"),
      },
      annotations: { destructiveHint: false },
    },
    ({ cutId }) =>
      safe(async () => {
        const bad = invalidCutId(cutId);
        if (bad) return bad;
        const cut = await api.approveCut(cutId);
        return ok(cutSummary(cut, "Cut approved.", api), cutView(cut));
      }),
  );

  // ---------- campaigns ----------

  const invalidId = (id: string, what: string, hint: string) =>
    UUID_RE.test(id) ? null : fail(new Error(`${what} must be a ${what.replace("Id", "")} id (uuid); ${hint}`));

  server.registerTool(
    "list_campaigns",
    {
      title: "List campaigns",
      description:
        "List the organiser's campaigns with their stage (DRAFT, FILMING, READY), type (single video or " +
        "multi-cut hook / content / cta) and their quests with ids. Use get_top_clips with a quest id to see " +
        "its clips, build_campaign_cut to assemble the video.",
      annotations: { readOnlyHint: true },
    },
    () =>
      safe(async () => {
        const list = await api.listCampaigns();
        const summary = list.length
          ? `${list.length} campaign(s):\n${list.map(campaignLine).join("\n")}`
          : "No campaigns yet. Use create_campaign to make one.";
        return ok(summary, list.map(campaignView));
      }),
  );

  const questFields = z.object({
    title: z.string().min(1).describe("Short quest title shown to attendees"),
    role: z
      .enum(["hook", "content", "cta"])
      .optional()
      .describe("Multi-cut only: hook (opening), content (any number), cta (closing). One hook and one cta."),
    visible: z.string().optional().describe("What must be visible in the clip"),
    said: z.string().optional().describe("What must be said out loud"),
    vibe: z.string().optional().describe("The mood or energy"),
    avoid: z.string().optional().describe("What must not appear"),
  });

  server.registerTool(
    "create_campaign",
    {
      title: "Create campaign",
      description:
        "Create a campaign with its quests and (by default) publish it so attendees can film. type 'single' = " +
        "one quest, the best clip becomes the video with logo, captions and song. type 'multi' = one hook " +
        "quest, one or more content quests, one cta quest; one clip of each is cut together. Criteria come " +
        "from the visible / said / vibe fields. Song, logo and colours come from the organiser's brand kit.",
      inputSchema: {
        name: z.string().min(1).describe("Campaign name"),
        type: z.enum(["single", "multi"]).describe("single video or multi-cut"),
        quests: z.array(questFields).min(1).describe("The quests, in order"),
        publish: z.boolean().default(true).describe("Publish right away (default true)"),
      },
    },
    ({ name, type, quests, publish }) =>
      safe(async () => {
        let campaign = await api.createCampaign({ name, type });
        for (const q of quests) await api.addCampaignQuest(campaign.id, q);
        campaign = publish ? await api.publishCampaign(campaign.id) : await api.getCampaign(campaign.id);
        return ok(`Created campaign:\n${campaignLine(campaign)}`, campaignView(campaign));
      }),
  );

  server.registerTool(
    "build_campaign_cut",
    {
      title: "Build campaign cut (draft)",
      description:
        "Assemble a DRAFT cut for a campaign: the best scored clip for each part (hook, content..., cta, or " +
        "the single clip). Nothing is rendered yet. Review the parts, optionally replace one with swap_clip " +
        "(pick candidates with get_top_clips on that part's quest), then call render_cut.",
      inputSchema: { campaignId: z.string().min(1).describe("Campaign id (uuid) from list_campaigns") },
    },
    ({ campaignId }) =>
      safe(async () => {
        const bad = invalidId(campaignId, "campaignId", "call list_campaigns to find it");
        if (bad) return bad;
        const cut = await api.createCampaignCut(campaignId);
        return ok(cutSummary(cut, "Draft ready. Use swap_clip to change a part, then render_cut.", api), cutView(cut));
      }),
  );

  server.registerTool(
    "swap_clip",
    {
      title: "Swap clip in a draft cut",
      description:
        "Replace the clip of one part of a campaign cut (partIndex as listed by build_campaign_cut or get_cut, " +
        "from 0) with another SCORED clip of the same quest. The cut goes back to DRAFT; call render_cut after.",
      inputSchema: {
        cutId: z.string().min(1).describe("Cut id (uuid)"),
        partIndex: z.number().int().min(0).describe("Part index, from 0"),
        submissionId: z.string().min(1).describe("Clip (submission) id from get_top_clips"),
      },
    },
    ({ cutId, partIndex, submissionId }) =>
      safe(async () => {
        const bad = invalidCutId(cutId) ?? invalidId(submissionId, "submissionId", "use get_top_clips");
        if (bad) return bad;
        const cut = await api.swapPart(cutId, partIndex, submissionId);
        return ok(cutSummary(cut, `Part ${partIndex} replaced. Call render_cut when done.`, api), cutView(cut));
      }),
  );

  server.registerTool(
    "render_cut",
    {
      title: "Render campaign cut",
      description:
        "Render a campaign cut (DRAFT, READY or FAILED) with the campaign's current video settings. Returns " +
        "at once with status RENDERING; renders take about 3 minutes, follow with get_cut.",
      inputSchema: { cutId: z.string().min(1).describe("Cut id (uuid)") },
    },
    ({ cutId }) =>
      safe(async () => {
        const bad = invalidCutId(cutId);
        if (bad) return bad;
        const cut = await api.renderCut(cutId);
        return ok(cutSummary(cut, `Rendering started. ${checkLater(cut.id)}`, api), cutView(cut));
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
      sendJson(res, 200, {
        ok: true,
        apiBaseUrl: opts.apiBaseUrl,
        publicApiBaseUrl: opts.publicApiBaseUrl || opts.apiBaseUrl,
      });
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
