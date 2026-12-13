// The Editor agent on a campaign cut. The script drafts the timeline, the
// agent reworks a copy of it, and the result is a new version of the cut that
// is rendered right away. Earlier versions are left as they are.

import { randomUUID } from "node:crypto";
import type { Hono } from "hono";
import { z } from "zod";
import { uploadedPicture, type AgentInput, type Asset } from "@truegc/ai";
import type { Campaign, Cut, Quest, Submission, Timeline } from "@truegc/contracts";
import type { CampaignDeps } from "./campaign-routes.ts";
import { carryEdit, type TimelinePart } from "./campaign-rules.ts";
import { conflict, notFound } from "./errors.ts";

export interface EditJob {
  id: string;
  campaignId: string;
  status: "RUNNING" | "DONE" | "FAILED";
  steps: string[];
  cutId?: string; // the new version, when DONE
  error?: string;
}

interface EditDeps extends CampaignDeps {
  campaignCutOr404: (id: string) => Promise<Cut & { campaignId: string }>;
  campaignOr404: (id: string) => Promise<Campaign>;
  partFor: (quest: Quest, sub: Submission, startSec?: number, endSec?: number) => Promise<TimelinePart>;
  timelineFor: (campaign: Campaign, parts: TimelinePart[]) => Promise<Timeline>;
}

const EditInput = z.object({
  brief: z.string().max(600).optional(),
});

/** The brand manual as base64. Only a PDF from the organiser's own uploads is read. */
async function readManual(url: string, organiserId: string): Promise<string> {
  if (!new URL(url).pathname.includes(`/brand/${organiserId}/`)) throw new Error("the brand manual must be an upload");
  const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`could not read the brand manual (${res.status})`);
  const bytes = Buffer.from(await res.arrayBuffer());
  if (bytes.length > 10_000_000 || bytes.subarray(0, 4).toString() !== "%PDF") {
    throw new Error("the brand manual must be a PDF under 10 MB");
  }
  return bytes.toString("base64");
}

const ThumbnailInput = z.object({ url: z.url().max(600).optional() });

/**
 * The agents' pick without another model call: the hook clip is the top ranked
 * one, and the moment is where the Criteria agent saw the quest done.
 */
function suggestedSec(timeline: Timeline, hook: Submission | null): number {
  const clip = timeline.clips[0]!;
  const seen = hook?.analysis?.criteria.find(
    (x) => x.passed && x.evidenceSec !== null && x.evidenceSec >= clip.startSec && x.evidenceSec < clip.endSec,
  )?.evidenceSec;
  return (seen ?? (clip.startSec + clip.endSec) / 2) - clip.startSec;
}

export function registerEditRoutes(app: Hono, deps: EditDeps) {
  const { store, ai, renderer, pipeline, parseBody } = deps;
  const jobs = new Map<string, EditJob>(); // lives as long as the process

  /** Store a still of the video as its thumbnail picture. */
  async function saveStill(campaign: Campaign, jpeg: Buffer): Promise<string> {
    const key = `${campaign.organiserId}/cover/thumbnail-${randomUUID().slice(0, 8)}.jpg`;
    const { uploadUrl, url } = await deps.files.createBrandUploadUrl(key, "image/jpeg");
    const res = await fetch(uploadUrl, { method: "PUT", headers: { "content-type": "image/jpeg" }, body: new Uint8Array(jpeg) });
    if (!res.ok) throw new Error(`could not store the thumbnail (${res.status})`);
    return url;
  }

  async function edit(job: EditJob, cut: Cut & { campaignId: string }, wish: z.infer<typeof EditInput>) {
    const campaign = await deps.campaignOr404(cut.campaignId);
    const questById = new Map(campaign.quests.map((q) => [q.id, q]));
    const parts: TimelinePart[] = [];
    const subs: Submission[] = [];
    for (const clip of cut.timeline!.clips) {
      const s = await store.getSubmission(clip.submissionId);
      const q = s && questById.get(s.questId);
      if (!s || !q) continue;
      parts.push({ ...(await deps.partFor(q, s, clip.startSec, clip.endSec)), caption: clip.caption });
      subs.push(s);
    }
    if (parts.length === 0) throw new Error("the timeline has no usable clips");
    const draft = carryEdit(cut.timeline!, await deps.timelineFor(campaign, parts));

    const input: AgentInput = {
      timeline: draft,
      brief: wish.brief?.trim() || undefined,
      campaign: campaign.name,
      clips: parts.map((p, i) => ({
        submissionId: p.submission.id,
        url: p.url,
        quest: p.quest.title,
        durationSec: subs[i]!.analysis?.quality.durationSec ?? p.endSec,
        summary: subs[i]!.analysis?.summary ?? "",
        best: subs[i]!.analysis?.bestSegment,
        said: subs[i]!.analysis?.transcript,
      })),
    };
    // The organiser chose the source of style: the manual, or colors and icon.
    const s = campaign.settings;
    const fromManual = s.brandSource === "manual";
    if (fromManual && !s.manualUrl) throw new Error("upload the brand manual first");
    const pictures: Asset[] = [];
    if (draft.brand.logoUrl) pictures.push(await uploadedPicture("logo", "the brand logo", draft.brand.logoUrl));
    if (!fromManual && s.iconUrl) pictures.push(await uploadedPicture("icon", "the brand's icon (favicon)", s.iconUrl));
    const references: Asset[] = [];
    for (const [i, url] of (s.references ?? []).entries()) {
      references.push(await uploadedPicture(`reference-${i + 1}`, "a story of the brand", url));
    }
    // What earlier versions looked like, so this one is not the same again.
    const previous = (await store.listCampaignCuts(campaign.id))
      .flatMap((x) => (x.timeline?.edit ? [x.timeline] : []))
      .slice(0, 3)
      .map((t) =>
        JSON.stringify({
          headlines: t.edit!.layers.flatMap((l) => (l.type === "text" && l.size >= 80 ? [{ x: l.x, y: l.y, size: l.size }] : [])),
          entrances: t.clips.map((c) => c.look?.enter?.wipe ?? (c.look?.enter ? "settle" : "default")),
        }),
      );
    Object.assign(input, {
      references,
      previous,
      assets: pictures,
      manual: fromManual ? await readManual(s.manualUrl!, campaign.organiserId) : undefined,
      website: !fromManual && s.website && /^https?:\/\//i.test(s.website) ? s.website : undefined,
    });
    const onStep = (step: string) => void job.steps.push(step);
    const result = renderer?.withStills
      ? await renderer.withStills(draft, async (still) => {
          const made = await ai.editCreatively(input, { still, onStep });
          const at = made.timeline.edit?.thumbnailSec;
          // An uploaded thumbnail is the organiser's choice and stays.
          if (at !== undefined && made.timeline.thumbnail?.source !== "upload") {
            const url = await saveStill(campaign, await still(made.timeline, at, 1));
            made.timeline.thumbnail = { url, source: "agent" };
          }
          return made;
        })
      : await ai.editCreatively(input, { onStep });

    const next = await store.createCut({
      questId: result.timeline.questId,
      campaignId: campaign.id,
      status: "RENDERING",
      timeline: result.timeline,
    });
    pipeline.enqueueCut(next.id);
    console.log(`editor agent on cut ${cut.id}: ${JSON.stringify(result.usage)}`);
    job.cutId = next.id;
  }

  app.post("/cuts/:id/edit", async (c) => {
    const cut = await deps.campaignCutOr404(c.req.param("id"));
    const wish = await parseBody<z.infer<typeof EditInput>>(c.req.raw, EditInput);
    if ([...jobs.values()].some((j) => j.status === "RUNNING" && j.campaignId === cut.campaignId)) {
      throw conflict("the editor is already working on this campaign");
    }
    const job: EditJob = { id: randomUUID(), campaignId: cut.campaignId, status: "RUNNING", steps: [] };
    jobs.set(job.id, job);
    void edit(job, cut, wish).then(
      () => (job.status = "DONE"),
      (err) => {
        console.error(`editor agent failed on cut ${cut.id}:`, err);
        job.status = "FAILED";
        job.error = err instanceof Error ? err.message : String(err);
      },
    );
    return c.json(job, 202);
  });

  // With a url: the organiser's own picture. Without: the agents suggest one.
  app.post("/cuts/:id/thumbnail", async (c) => {
    const cut = await deps.campaignCutOr404(c.req.param("id"));
    const { url } = await parseBody<z.infer<typeof ThumbnailInput>>(c.req.raw, ThumbnailInput);
    const timeline = cut.timeline!;
    if (url) {
      return c.json(await store.updateCut(cut.id, { timeline: { ...timeline, thumbnail: { url, source: "upload" } } }));
    }
    if (!renderer?.withStills) throw conflict("no renderer here to take a frame");
    const campaign = await deps.campaignOr404(cut.campaignId);
    // Stored clip urls expire: sign them again before reading frames.
    const clips = [];
    for (const clip of timeline.clips) {
      const sub = await store.getSubmission(clip.submissionId);
      clips.push(sub ? { ...clip, url: await deps.files.playbackUrl(sub.storagePath, 3600) } : clip);
    }
    const fresh: Timeline = { ...timeline, clips };
    const at = timeline.edit?.thumbnailSec ?? suggestedSec(fresh, await store.getSubmission(clips[0]!.submissionId));
    const picture = await saveStill(campaign, await renderer.withStills(fresh, (still) => still(fresh, at, 1)));
    const current = (await store.getCut(cut.id))!.timeline!;
    return c.json(await store.updateCut(cut.id, { timeline: { ...current, thumbnail: { url: picture, source: "agent" } } }));
  });

  app.get("/edits/:id", (c) => {
    const job = jobs.get(c.req.param("id"));
    if (!job) throw notFound("edit");
    return c.json(job);
  });
}
