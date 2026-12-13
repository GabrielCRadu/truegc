// Campaign routes (design decisions 2026-12-12): campaigns and their quests,
// brand kit and uploads, draft cuts with clip swap, feed and profile.

import { closingTime } from "./quest-limits.ts";
import { randomUUID } from "node:crypto";
import type { Context, Hono } from "hono";
import type { z } from "zod";
import {
  AddBrandAssetInput,
  CampaignStage,
  CreateCampaignInput,
  QuestFieldsInput,
  SwapPartInput,
  UpdateBrandKitInput,
  UpdateCampaignInput,
  UploadUrlInput,
  type BrandAsset,
  type BrandKit,
  type Campaign,
  type Cut,
  type FeedItem,
  type Profile,
  type ProfileVideoState,
  type Quest,
  type Submission,
  type Timeline,
} from "@truegc/contracts";
import type { Ai, Files, Renderer, Store } from "./ports.ts";
import { DEFAULT_ORGANISER_ID } from "./ports.ts";
import type { Pipeline } from "./pipeline.ts";
import { badRequest, conflict, notFound } from "./errors.ts";
import { registerEditRoutes } from "./edit-routes.ts";
import {
  bestClip,
  buildCampaignTimeline,
  carryEdit,
  criteriaFromFields,
  defaultSettings,
  partQuests,
  publishProblem,
  questDescription,
  segmentFor,
  type TimelinePart,
} from "./campaign-rules.ts";

export interface CampaignDeps {
  ai: Ai;
  renderer?: Renderer;
  store: Store;
  files: Files;
  pipeline: Pipeline;
  parseBody: <T>(req: Request, schema: z.ZodType) => Promise<T>;
  idParam: (value: string, what: string) => string;
  isUuid: (s: string | undefined) => s is string;
}

const CLIP_URL_TTL_SEC = 7 * 24 * 3600;

const safeName = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[^\w.\-]+/g, "-")
    .replace(/-+/g, "-")
    .slice(-80) || "file";

export function registerCampaignRoutes(app: Hono, deps: CampaignDeps) {
  const { store, files, pipeline, parseBody, idParam, isUuid } = deps;

  const organiserOf = async (c: Context): Promise<string> => {
    const id = c.req.header("x-organiser-id") || DEFAULT_ORGANISER_ID;
    if (!isUuid(id)) throw badRequest("x-organiser-id must be a user id (uuid)");
    const u = await store.getUser(id);
    if (u?.role !== "organiser") throw badRequest("unknown organiser");
    return id;
  };

  const campaignOr404 = async (id: string, publishedOnly = false): Promise<Campaign> => {
    const c = await store.getCampaign(idParam(id, "campaign"), { publishedOnly });
    if (!c) throw notFound("campaign");
    return c;
  };

  const kitWithDefaults = async (organiserId: string): Promise<BrandKit> =>
    (await store.getBrandKit(organiserId)) ?? {
      organiserId,
      logoUrl: null,
      primaryColor: "#1F3AFF",
      accentColor: "#FF7A1A",
      palette: [],
      font: "Bricolage Grotesque",
      fontUrl: null,
      assets: [],
    };

  // ---------- Campaigns ----------

  app.post("/campaigns", async (c) => {
    const organiserId = await organiserOf(c);
    const input = await parseBody<{ name: string; type: "single" | "multi"; coverUrl?: string | null }>(
      c.req.raw,
      CreateCampaignInput,
    );
    const kit = await store.getBrandKit(organiserId);
    const campaign = await store.createCampaign({
      organiserId,
      name: input.name,
      type: input.type,
      coverUrl: input.coverUrl ?? null,
      settings: defaultSettings(kit),
    });
    return c.json(campaign, 201);
  });

  app.get("/campaigns", async (c) => {
    const stageQ = c.req.query("stage");
    const stage = stageQ ? CampaignStage.safeParse(stageQ) : null;
    if (stage && !stage.success) throw badRequest("bad stage");
    const publishedOnly = c.req.query("published") === "1";
    // The phone sees every organiser's published campaigns; the web its own.
    const organiserId = publishedOnly ? undefined : await organiserOf(c);
    return c.json(await store.listCampaigns({ organiserId, stage: stage?.data, publishedOnly }));
  });

  app.get("/campaigns/:id", async (c) =>
    c.json(await campaignOr404(c.req.param("id"), c.req.query("published") === "1")),
  );

  app.patch("/campaigns/:id", async (c) => {
    const campaign = await campaignOr404(c.req.param("id"));
    const input = await parseBody<{ name?: string; coverUrl?: string | null; settings?: Partial<Campaign["settings"]> }>(
      c.req.raw,
      UpdateCampaignInput,
    );
    const settings = input.settings ? { ...campaign.settings, ...input.settings } : undefined;
    if (settings) await checkAssets(campaign.organiserId, settings.songAssetId, "song");
    if (settings) await checkAssets(campaign.organiserId, settings.transitionSoundAssetId, "sound");
    return c.json(
      await store.updateCampaign(campaign.id, {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.coverUrl !== undefined ? { coverUrl: input.coverUrl } : {}),
        ...(settings ? { settings } : {}),
      }),
    );
  });

  async function checkAssets(organiserId: string, id: string | null | undefined, kind: BrandAsset["kind"]) {
    if (!id) return;
    const a = isUuid(id) ? await store.getBrandAsset(id) : null;
    const kit = await store.getBrandKit(organiserId);
    const owned = kit?.assets.some((x) => x.id === id);
    if (!a || !owned || a.kind !== kind) throw badRequest(`${kind} asset not found in the brand kit`);
  }

  // ---------- Campaign quests ----------

  type Fields = {
    title: string;
    role?: Quest["role"];
    position?: number;
    visible?: string | null;
    said?: string | null;
    vibe?: string | null;
    avoid?: string | null;
    referenceVideoUrl?: string | null;
    durationMin?: number | null;
    spots?: number | null;
  };

  app.post("/campaigns/:id/quests", async (c) => {
    const campaign = await campaignOr404(c.req.param("id"));
    const f = await parseBody<Fields>(c.req.raw, QuestFieldsInput);
    if (campaign.type === "single" && campaign.quests.length >= 1) {
      throw conflict("a single video campaign has exactly one quest");
    }
    if (campaign.type === "multi" && !f.role) throw badRequest("multi-cut quests need a role: hook, content or cta");
    if (campaign.type === "multi" && f.role !== "content" && campaign.quests.some((q) => q.role === f.role)) {
      throw conflict(`this campaign already has a ${f.role} quest`);
    }
    const position =
      f.position ?? (f.role === "content" ? campaign.quests.filter((q) => q.role === "content").length : 0);
    const quest = await store.createQuest({
      organiserId: campaign.organiserId,
      title: f.title,
      description: questDescription(f),
      criteria: criteriaFromFields(f),
      campaignId: campaign.id,
      role: campaign.type === "single" ? null : (f.role ?? null),
      position,
      status: "DRAFT", // published with POST /campaigns/:id/publish
      visible: f.visible ?? null,
      said: f.said ?? null,
      vibe: f.vibe ?? null,
      avoid: f.avoid ?? null,
      referenceVideoUrl: f.referenceVideoUrl ?? null,
      durationMin: f.durationMin ?? null,
      spots: f.spots ?? null,
    });
    return c.json(quest, 201);
  });

  const draftQuestOr409 = async (id: string): Promise<Quest> => {
    const q = await store.getQuest(idParam(id, "quest"));
    if (!q) throw notFound("quest");
    if (q.status !== "DRAFT") throw conflict("only draft quests can be changed (this one is published)");
    return q;
  };

  app.patch("/quests/:id", async (c) => {
    const q = await draftQuestOr409(c.req.param("id"));
    const f = await parseBody<Partial<Fields>>(c.req.raw, QuestFieldsInput.partial());
    const merged = { ...q, ...f, title: f.title ?? q.title };
    return c.json(
      await store.updateQuest(q.id, {
        ...f,
        description: questDescription(merged),
        criteria: criteriaFromFields(merged),
      }),
    );
  });

  app.delete("/quests/:id", async (c) => {
    const q = await draftQuestOr409(c.req.param("id"));
    await store.deleteQuest(q.id);
    return c.body(null, 204);
  });

  app.post("/campaigns/:id/publish", async (c) => {
    const campaign = await campaignOr404(c.req.param("id"));
    const problem = publishProblem(campaign);
    if (problem) throw conflict(problem);
    for (const q of campaign.quests) {
      // The clock of a sidequest starts when it is published.
      if (q.status === "DRAFT") await store.updateQuest(q.id, { status: "PUBLISHED", closesAt: closingTime(q.durationMin) });
    }
    const stage = campaign.stage === "DRAFT" ? "FILMING" : campaign.stage;
    return c.json(await store.updateCampaign(campaign.id, { stage }));
  });

  // ---------- Brand kit and uploads ----------

  app.get("/brand-kit", async (c) => c.json(await kitWithDefaults(await organiserOf(c))));

  app.put("/brand-kit", async (c) => {
    const organiserId = await organiserOf(c);
    const patch = await parseBody<Record<string, unknown>>(c.req.raw, UpdateBrandKitInput);
    return c.json(await store.saveBrandKit(organiserId, patch));
  });

  app.post("/uploads", async (c) => {
    const organiserId = await organiserOf(c);
    const input = await parseBody<{ kind: string; fileName: string; contentType: string }>(
      c.req.raw,
      UploadUrlInput,
    );
    const key = `${organiserId}/${input.kind}/${randomUUID().slice(0, 8)}-${safeName(input.fileName)}`;
    return c.json(await files.createBrandUploadUrl(key, input.contentType));
  });

  app.post("/brand-kit/assets", async (c) => {
    const organiserId = await organiserOf(c);
    const a = await parseBody<{ kind: BrandAsset["kind"]; name: string; url: string }>(c.req.raw, AddBrandAssetInput);
    return c.json(await store.addBrandAsset(organiserId, a), 201);
  });

  app.delete("/brand-kit/assets/:id", async (c) => {
    const organiserId = await organiserOf(c);
    await store.deleteBrandAsset(organiserId, idParam(c.req.param("id"), "asset"));
    return c.body(null, 204);
  });

  // ---------- Campaign cuts: draft timeline, swap, render ----------

  async function timelineFor(campaign: Campaign, parts: TimelinePart[]) {
    const kit = await store.getBrandKit(campaign.organiserId);
    const assets = new Map((kit?.assets ?? []).map((a) => [a.id, a]));
    return buildCampaignTimeline({ campaign, kit, assets, parts });
  }

  async function partFor(quest: Quest, sub: Submission, startSec?: number, endSec?: number): Promise<TimelinePart> {
    const seg = segmentFor(sub, startSec, endSec);
    return { quest, submission: sub, url: await files.playbackUrl(sub.storagePath, CLIP_URL_TTL_SEC), ...seg };
  }

  // A double click gets the draft that is already being made.
  const drafting = new Map<string, Promise<Cut>>();
  app.post("/campaigns/:id/cuts", async (c) => {
    const campaign = await campaignOr404(c.req.param("id"));
    let draft = drafting.get(campaign.id);
    if (!draft) {
      draft = draftCut(campaign).finally(() => drafting.delete(campaign.id));
      drafting.set(campaign.id, draft);
    }
    return c.json(await draft, 201);
  });

  const draftCut = async (campaign: Campaign): Promise<Cut> => {
    const parts: TimelinePart[] = [];
    for (const q of partQuests(campaign)) {
      const best = bestClip(await store.listQuestSubmissions(q.id));
      if (best) parts.push(await partFor(q, best));
    }
    if (parts.length === 0) throw conflict("no scored clips yet in this campaign");
    const timeline = await timelineFor(campaign, parts);
    // Clicking again with nothing new gives back the draft that is already there.
    const [latest] = await store.listCampaignCuts(campaign.id);
    if (latest?.status === "DRAFT" && latest.timeline && pickedClips(latest.timeline) === pickedClips(timeline)) return latest;
    return store.createCut({ questId: timeline.questId, campaignId: campaign.id, status: "DRAFT", timeline });
  };

  const pickedClips = (t: Timeline) => t.clips.map((c) => `${c.submissionId}:${c.startSec}:${c.endSec}`).join("|");

  app.get("/campaigns/:id/cuts", async (c) => {
    const campaign = await campaignOr404(c.req.param("id"));
    return c.json(await store.listCampaignCuts(campaign.id));
  });

  const campaignCutOr404 = async (id: string): Promise<Cut & { campaignId: string }> => {
    const cut = await store.getCut(idParam(id, "cut"));
    if (!cut) throw notFound("cut");
    if (!cut.campaignId || !cut.timeline) throw conflict("not a campaign cut");
    return cut as Cut & { campaignId: string };
  };

  app.put("/cuts/:id/parts/:index", async (c) => {
    const cut = await campaignCutOr404(c.req.param("id"));
    if (cut.status === "RENDERING" || cut.status === "APPROVED") {
      throw conflict(`cut is ${cut.status}; clips can be swapped in DRAFT, READY or FAILED`);
    }
    const index = Number(c.req.param("index"));
    const timeline = cut.timeline!;
    if (!Number.isInteger(index) || index < 0 || index >= timeline.clips.length) throw notFound("part");
    const input = await parseBody<{ submissionId: string; startSec?: number; endSec?: number; caption?: string | null }>(
      c.req.raw,
      SwapPartInput,
    );
    const sub = isUuid(input.submissionId) ? await store.getSubmission(input.submissionId) : null;
    if (!sub) throw notFound("submission");
    if (sub.status !== "SCORED") throw conflict("only SCORED clips can be used");

    const campaign = await campaignOr404(cut.campaignId);
    const questById = new Map(campaign.quests.map((q) => [q.id, q]));
    const target = timeline.clips[index]!;
    const partQuest = questById.get(target.questId ?? "") ?? null;
    if (partQuest ? sub.questId !== partQuest.id : !questById.has(sub.questId)) {
      throw conflict("this clip belongs to another quest");
    }

    // Rebuild the whole timeline so captions and timings stay consistent.
    const parts: TimelinePart[] = [];
    for (const [i, clip] of timeline.clips.entries()) {
      const quest = questById.get(clip.questId ?? sub.questId) ?? questById.get(sub.questId)!;
      if (i === index) {
        const kept = clip.submissionId === sub.id ? clip.caption : undefined;
        const caption = input.caption === undefined ? kept : (input.caption ?? undefined);
        parts.push({ ...(await partFor(quest, sub, input.startSec, input.endSec)), caption });
      } else {
        const s = await store.getSubmission(clip.submissionId);
        if (!s) continue;
        parts.push({ ...(await partFor(quest, s, clip.startSec, clip.endSec)), caption: clip.caption });
      }
    }
    const next = carryEdit(timeline, await timelineFor(campaign, parts));
    return c.json(await store.updateCut(cut.id, { timeline: next, status: "DRAFT", videoUrl: null, error: null }));
  });

  app.post("/cuts/:id/render", async (c) => {
    const cut = await campaignCutOr404(c.req.param("id"));
    if (cut.status === "RENDERING") return c.json(cut, 202);
    if (cut.status === "APPROVED") throw conflict("cut is APPROVED");
    // Settings may have changed since the draft: rebuild from the same clips.
    const campaign = await campaignOr404(cut.campaignId);
    const questById = new Map(campaign.quests.map((q) => [q.id, q]));
    const parts: TimelinePart[] = [];
    for (const clip of cut.timeline!.clips) {
      const s = await store.getSubmission(clip.submissionId);
      const q = s && questById.get(s.questId);
      if (s && q) parts.push({ ...(await partFor(q, s, clip.startSec, clip.endSec)), caption: clip.caption });
    }
    if (parts.length === 0) throw conflict("the timeline has no usable clips");
    const timeline = carryEdit(cut.timeline!, await timelineFor(campaign, parts));
    const updated = await store.updateCut(cut.id, { status: "RENDERING", timeline, error: null, videoUrl: null });
    pipeline.enqueueCut(cut.id);
    return c.json(updated, 202);
  });

  registerEditRoutes(app, { ...deps, campaignCutOr404, campaignOr404, partFor, timelineFor });

  // ---------- Phone: feed and profile ----------

  app.get("/feed", async (c) => {
    const [cuts, userList] = await Promise.all([store.listApprovedCuts(), store.listUsers()]);
    const users = new Map(userList.map((u) => [u.id, u]));
    const items = await Promise.all(
      cuts.map(async (cut): Promise<FeedItem | null> => {
        if (!cut.videoUrl || !cut.campaignId) return null;
        const [campaign, subs] = await Promise.all([
          store.getCampaign(cut.campaignId),
          Promise.all((cut.timeline?.clips ?? []).map((clip) => store.getSubmission(clip.submissionId))),
        ]);
        if (!campaign) return null;
        const creators = new Map<string, { id: string; name: string }>();
        for (const s of subs) {
          const u = s && users.get(s.attendeeId);
          if (u) creators.set(u.id, { id: u.id, name: u.name });
        }
        return {
          cutId: cut.id,
          campaignId: campaign.id,
          campaignName: campaign.name,
          videoUrl: cut.videoUrl,
          creators: [...creators.values()],
          approvedAt: cut.approvedAt,
        };
      }),
    );
    return c.json(items.filter((x): x is FeedItem => x !== null));
  });

  app.get("/users/:id/profile", async (c) => {
    const id = idParam(c.req.param("id"), "user");
    const [user, subs, approved] = await Promise.all([
      store.getUser(id),
      store.listAttendeeSubmissions(id),
      store.listApprovedCuts(),
    ]);
    if (!user) throw notFound("user");
    const inFeed = new Set(approved.flatMap((cut) => (cut.timeline?.clips ?? []).map((x) => x.submissionId)));
    // Distinct quests, then distinct campaigns, each batch in parallel.
    const questIds = [...new Set(subs.map((s) => s.questId))];
    const quests = new Map(await Promise.all(questIds.map(async (qid) => [qid, await store.getQuest(qid)] as const)));
    const campaignIds = [...new Set([...quests.values()].map((q) => q?.campaignId).filter((x): x is string => !!x))];
    const campaigns = new Map(
      await Promise.all(campaignIds.map(async (cid) => [cid, await store.getCampaign(cid)] as const)),
    );
    // UPLOADED = the file never fully arrived (cancelled or failed send).
    const videos: Profile["videos"] = subs.filter((s) => s.status !== "UPLOADED").map((s) => {
      const q = quests.get(s.questId);
      const cid = q?.campaignId ?? null;
      const state: ProfileVideoState =
        s.status === "REJECTED"
          ? "REJECTED"
          : inFeed.has(s.id)
            ? "IN_FEED"
            : s.status === "SCORED"
              ? "SCORED"
              : "CHECKING";
      return {
        submission: s,
        questTitle: q?.title ?? "",
        campaignName: cid ? (campaigns.get(cid)?.name ?? null) : null,
        state,
      };
    });
    const profile: Profile = { user, questCount: questIds.length, videos };
    return c.json(profile);
  });
}
