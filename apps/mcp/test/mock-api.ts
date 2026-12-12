import { randomUUID } from "node:crypto";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { pathToFileURL } from "node:url";
import {
  CreateQuestInput,
  Cut,
  Quest,
  Submission,
  type Analysis,
} from "@truegc/contracts";

// Tiny in-memory stand-in for apps/api, just the endpoints the MCP tools use
// (see docs/api.md). Ids are uuids like the real API. Run standalone: tsx test/mock-api.ts [port]

const ORGANISER = "00000000-0000-0000-0000-000000000001";
export const DEMO_QUEST_ID = "11111111-1111-4111-8111-111111111111";
const now = () => new Date().toISOString();
const newId = () => randomUUID();

function analysis(submissionId: string, score: number, brandSafe: boolean): Analysis {
  return {
    submissionId,
    quality: { blackRatio: 0, blurScore: 0.1, loudnessLufs: -16, durationSec: 12, ok: true },
    safety: { rejected: false, brandSafe },
    criteria: [
      { id: "c1", passed: true, confidence: 0.9, evidenceSec: 2.5, reason: "Crowd jumping visible" },
      {
        id: "c2",
        passed: score > 60,
        confidence: 0.7,
        evidenceSec: score > 60 ? 8 : null,
        reason: score > 60 ? "Slogan shouted clearly" : "Slogan not heard",
      },
    ],
    roles: { hook: score / 100, content: 0.6, cta: 0.3 },
    bestSegment: { startSec: 1, endSec: 6 },
    summary: `Clip with score ${score}`,
    score,
  };
}

export function startMockApi(port = 0, renderMs = 2000) {
  const quests = new Map<string, Quest>();
  const submissions = new Map<string, Submission>();
  const cuts = new Map<string, Cut>();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const campaigns = new Map<string, any>();

  const q: Quest = Quest.parse({
    id: DEMO_QUEST_ID,
    organiserId: ORGANISER,
    title: "Main stage jump",
    description: "Film the crowd jumping at the main stage and shout the slogan",
    criteria: [
      { id: "c1", type: "visual", description: "Crowd jumping at the main stage" },
      { id: "c2", type: "phrase", description: "Someone shouts the slogan" },
    ],
    brand: { primaryColor: "#111111", accentColor: "#ff3366", font: "Inter", ctaText: "Join us" },
    createdAt: now(),
  });
  quests.set(q.id, q);

  const addSub = (status: Submission["status"], score: number | null, brandSafe: boolean | null, rejectReason: string | null = null) => {
    const id = newId();
    const s = Submission.parse({
      id,
      questId: q.id,
      attendeeId: "att-1",
      status,
      storagePath: `uploads/${id}.mp4`,
      score,
      brandSafe,
      rejectReason,
      analysis: status === "SCORED" && score !== null ? analysis(id, score, brandSafe ?? true) : null,
      createdAt: now(),
    });
    submissions.set(id, s);
  };
  addSub("SCORED", 55, true);
  addSub("SCORED", 91, true);
  addSub("SCORED", 72, false);
  addSub("PROCESSING", null, null);
  addSub("REJECTED", null, null, "Video is mostly black");

  // Test controls: make the next n GET /cuts/:id answer 500, or delay the next request.
  let failCutGets = 0;
  let delayNextMs = 0;
  let requestCount = 0;

  const send = (res: http.ServerResponse, status: number, body: unknown) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(body));
  };
  const readBody = async (req: http.IncomingMessage) => {
    let text = "";
    for await (const chunk of req) text += chunk;
    return text ? JSON.parse(text) : undefined;
  };

  const server = http.createServer(async (req, res) => {
    const path = (req.url ?? "/").split("?")[0] ?? "/";
    const parts = path.split("/").filter(Boolean);
    const m = req.method;
    requestCount++;
    if (delayNextMs > 0) {
      const ms = delayNextMs;
      delayNextMs = 0;
      await new Promise((r) => setTimeout(r, ms));
    }
    try {
      if (m === "GET" && path === "/health") return send(res, 200, { ok: true, store: "memory" });

      if (parts[0] === "quests") {
        if (parts.length === 1 && m === "GET") {
          return send(res, 200, [...quests.values()].reverse());
        }
        if (parts.length === 1 && m === "POST") {
          const parsed = CreateQuestInput.safeParse(await readBody(req));
          if (!parsed.success) return send(res, 400, { error: "invalid quest", details: parsed.error.issues });
          const quest: Quest = {
            id: newId(),
            organiserId: ORGANISER,
            title: parsed.data.title,
            description: parsed.data.description,
            criteria: [{ id: "c1", type: "action", description: `Do: ${parsed.data.description}` }],
            brand: parsed.data.brand ?? null,
            createdAt: now(),
          };
          quests.set(quest.id, quest);
          return send(res, 201, quest);
        }
        const quest = quests.get(parts[1] ?? "");
        if (!quest) return send(res, 404, { error: "quest not found" });
        if (parts.length === 2 && m === "GET") return send(res, 200, quest);
        if (parts[2] === "submissions" && m === "GET") {
          const list = [...submissions.values()]
            .filter((s) => s.questId === quest.id)
            .sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
          return send(res, 200, list);
        }
        if (parts[2] === "cuts" && m === "POST") {
          if (!quest.brand) return send(res, 409, { error: "quest has no brand kit" });
          const brand = quest.brand;
          const cut: Cut = {
            id: newId(),
            questId: quest.id,
            status: "RENDERING",
            timeline: null,
            videoUrl: null,
            error: null,
            createdAt: now(),
          };
          cuts.set(cut.id, cut);
          setTimeout(() => {
            const best = [...submissions.values()]
              .filter((s) => s.questId === quest.id && s.status === "SCORED" && s.brandSafe)
              .sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
            const roles = ["hook", "content", "cta"] as const;
            cuts.set(
              cut.id,
              Cut.parse({
                ...cut,
                status: "READY",
                videoUrl: `http://mock/renders/${cut.id}.mp4`,
                timeline: {
                  questId: quest.id,
                  template: "hook-content-cta",
                  clips: best.map((s, i) => ({
                    submissionId: s.id,
                    url: `http://mock/uploads/${s.id}.mp4`,
                    startSec: 1,
                    endSec: 4,
                    role: roles[Math.min(i, 2)],
                  })),
                  captions: [{ text: "Jump with us", startSec: 0, endSec: 2 }],
                  brand,
                },
              }),
            );
          }, renderMs);
          return send(res, 202, cut);
        }
      }

      // ---------- campaigns (just enough for the MCP campaign tools) ----------
      if (parts[0] === "campaigns") {
        if (parts.length === 1 && m === "GET") return send(res, 200, [...campaigns.values()].reverse());
        if (parts.length === 1 && m === "POST") {
          const body = await readBody(req);
          const c = { id: newId(), organiserId: ORGANISER, name: body.name, type: body.type, coverUrl: null,
            stage: "DRAFT", settings: {}, quests: [] as Quest[], createdAt: now() };
          campaigns.set(c.id, c);
          return send(res, 201, c);
        }
        const c = campaigns.get(parts[1] ?? "");
        if (!c) return send(res, 404, { error: "campaign not found" });
        if (parts.length === 2 && m === "GET") return send(res, 200, c);
        if (parts[2] === "quests" && m === "POST") {
          const body = await readBody(req);
          if (c.type === "multi" && !body.role) return send(res, 400, { error: "multi-cut quests need a role" });
          const quest: Quest = { id: newId(), organiserId: ORGANISER, title: body.title, description: body.title,
            criteria: [{ id: "c1", type: "visual", description: body.visible ?? body.title }], brand: null,
            createdAt: now(), campaignId: c.id, role: body.role ?? null, status: "DRAFT" };
          c.quests.push(quest);
          return send(res, 201, quest);
        }
        if (parts[2] === "publish" && m === "POST") {
          c.quests = c.quests.map((q: Quest) => ({ ...q, status: "PUBLISHED" as const }));
          c.stage = "FILMING";
          return send(res, 200, c);
        }
        if (parts[2] === "cuts" && m === "POST") {
          const best = [...submissions.values()].filter((s) => s.status === "SCORED");
          const roles = c.type === "single" ? (["hook"] as const) : (["hook", "content", "cta"] as const);
          const cut = Cut.parse({
            id: newId(), questId: c.quests[0]?.id ?? DEMO_QUEST_ID, campaignId: c.id, status: "DRAFT",
            videoUrl: null, error: null, createdAt: now(),
            timeline: {
              questId: c.quests[0]?.id ?? DEMO_QUEST_ID, campaignId: c.id,
              template: c.type === "single" ? "single" : "hook-content-cta",
              clips: roles.map((role, i) => ({ submissionId: best[i % best.length]!.id, url: "http://mock/x.mp4",
                startSec: 1, endSec: 4, role, questId: c.quests[i]?.id })),
              captions: [], brand: { primaryColor: "#111111", accentColor: "#ff3366", font: "Inter", ctaText: "Go" },
            },
          });
          cuts.set(cut.id, cut);
          return send(res, 201, cut);
        }
      }

      if (parts[0] === "cuts" && parts[2] === "parts" && m === "PUT") {
        const cut = cuts.get(parts[1] ?? "");
        if (!cut?.timeline) return send(res, 404, { error: "cut not found" });
        const i = Number(parts[3]);
        if (!(i >= 0 && i < cut.timeline.clips.length)) return send(res, 404, { error: "part not found" });
        const body = await readBody(req);
        cut.timeline.clips[i] = { ...cut.timeline.clips[i]!, submissionId: body.submissionId };
        cut.status = "DRAFT";
        return send(res, 200, cut);
      }

      if (parts[0] === "cuts" && parts[2] === "render" && m === "POST") {
        const cut = cuts.get(parts[1] ?? "");
        if (!cut) return send(res, 404, { error: "cut not found" });
        cut.status = "RENDERING";
        setTimeout(() => {
          cut.status = "READY";
          cut.videoUrl = `http://mock/renders/${cut.id}.mp4`;
        }, renderMs);
        return send(res, 202, cut);
      }

      if (parts[0] === "cuts" && parts.length === 2 && m === "GET") {
        if (failCutGets > 0) {
          failCutGets--;
          return send(res, 500, { error: "transient database error" });
        }
        const cut = cuts.get(parts[1] ?? "");
        return cut ? send(res, 200, cut) : send(res, 404, { error: "cut not found" });
      }

      if (parts[0] === "cuts" && parts.length === 3 && parts[2] === "approve" && m === "POST") {
        const cut = cuts.get(parts[1] ?? "");
        if (!cut) return send(res, 404, { error: "cut not found" });
        if (cut.status !== "READY") return send(res, 409, { error: `cut is ${cut.status}, not READY` });
        const approved: Cut = { ...cut, status: "APPROVED" };
        cuts.set(cut.id, approved);
        return send(res, 200, approved);
      }

      return send(res, 404, { error: "not found" });
    } catch (err) {
      return send(res, 500, { error: err instanceof Error ? err.message : String(err) });
    }
  });

  type MockApi = {
    url: string;
    close: () => void;
    failCutGets: (n: number) => void;
    delayNext: (ms: number) => void;
    requests: () => number;
  };
  return new Promise<MockApi>((resolve) => {
    server.listen(port, () => {
      const p = (server.address() as AddressInfo).port;
      resolve({
        url: `http://localhost:${p}`,
        close: () => {
          server.close();
          server.closeAllConnections();
        },
        failCutGets: (n) => {
          failCutGets = n;
        },
        delayNext: (ms) => {
          delayNextMs = ms;
        },
        requests: () => requestCount,
      });
    });
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { url } = await startMockApi(Number(process.argv[2] || 8787));
  console.log(`mock api on ${url}`);
}
