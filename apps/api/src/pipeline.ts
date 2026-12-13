// Job runner: clip processing and cut building, run in-process.
//
// Only one machine should run the worker against the shared database
// (WORKER=off on the others). The worker polls the DB for PROCESSING clips
// and RENDERING cuts, so work created by any API instance gets picked up.

import { isClosed, unusableReason } from "./quest-limits.ts";
import { rm } from "node:fs/promises";
import { extname, join } from "node:path";
import { tmpdir } from "node:os";
import { Analysis, Timeline } from "@truegc/contracts";
import type { Ai, Files, Renderer, Store } from "./ports.ts";
import { DEFAULT_BRAND } from "./ports.ts";
import { JobQueue } from "./queue.ts";

export interface PipelineDeps {
  store: Store;
  files: Files;
  ai: Ai;
  renderer: Renderer;
}

export interface PipelineOptions {
  clipConcurrency?: number;
  clipTimeoutMs?: number;
  renderTimeoutMs?: number;
  /** Max clips handed to buildTimeline. */
  maxCutClips?: number;
  /** false (WORKER=off): never process here; another machine's worker does. */
  enabled?: boolean;
}

const CLIP_URL_TTL_SEC = 7 * 24 * 3600;

export function createPipeline(deps: PipelineDeps, opts: PipelineOptions = {}) {
  const { store, files, ai, renderer } = deps;
  const workDir = join(process.env.TRUEGC_TMP || join(tmpdir(), "truegc"), "clips");

  const clips = new JobQueue(
    "clips",
    opts.clipConcurrency ?? 2,
    opts.clipTimeoutMs ?? 600_000,
    async (id) => {
      const s = await store.getSubmission(id);
      if (s?.status !== "PROCESSING") return;
      await store.updateSubmission(id, {
        status: "REJECTED",
        rejectReason: "processing error",
        score: null,
        brandSafe: null,
      });
    },
  );

  // Rendering is CPU heavy: one at a time.
  const cuts = new JobQueue("cuts", 1, opts.renderTimeoutMs ?? 1_200_000, async (id, err) => {
    const c = await store.getCut(id);
    if (c?.status !== "RENDERING") return;
    await store.updateCut(id, {
      status: "FAILED",
      error: err instanceof Error ? err.message : String(err),
    });
  });

  async function processSubmission(id: string, signal: AbortSignal): Promise<void> {
    const sub = await store.getSubmission(id);
    if (sub?.status !== "PROCESSING") return;
    const quest = await store.getQuest(sub.questId);
    if (!quest) throw new Error(`quest ${sub.questId} not found`);

    const local = join(workDir, `${id}${extname(sub.storagePath) || ".mp4"}`);
    try {
      await files.downloadUpload(sub.storagePath, local, signal);
      signal.throwIfAborted();
      const analysis = Analysis.parse(await ai.analyzeClip(local, quest, id, { signal }));

      // A timed-out job may finish late: never overwrite its REJECTED state.
      if (signal.aborted) return;
      const current = await store.getSubmission(id);
      if (current?.status !== "PROCESSING") return;

      // In a limited quest that is still open, a clip nobody can use gives its
      // place back and its file is deleted.
      const unusable = quest.spots && !isClosed(quest) ? unusableReason(analysis) : null;
      if (unusable) {
        await store.updateSubmission(id, { status: "REJECTED", rejectReason: unusable, analysis, score: null, brandSafe: analysis.safety.rejected ? false : null });
        try {
          await files.removeUpload(sub.storagePath);
          await store.updateSubmission(id, { fileDeleted: true });
        } catch (err) {
          console.warn(`[clips] could not delete ${sub.storagePath}: ${err instanceof Error ? err.message : err}`);
        }
      } else if (!analysis.quality.ok) {
        await store.updateSubmission(id, {
          status: "REJECTED",
          rejectReason: `quality: ${analysis.quality.reason ?? "low quality"}`,
          analysis,
          score: null,
          brandSafe: null,
        });
      } else if (analysis.safety.rejected) {
        await store.updateSubmission(id, {
          status: "REJECTED",
          rejectReason: `safety: ${analysis.safety.reason ?? "not allowed"}`,
          analysis,
          score: null,
          brandSafe: false,
        });
      } else {
        await store.updateSubmission(id, {
          status: "SCORED",
          rejectReason: null,
          analysis,
          score: analysis.score,
          brandSafe: analysis.safety.brandSafe,
        });
      }
    } finally {
      await rm(local, { force: true });
    }
  }

  async function buildCut(cutId: string, signal: AbortSignal): Promise<void> {
    const cut = await store.getCut(cutId);
    if (cut?.status !== "RENDERING") return;

    // Campaign cuts carry their timeline (built and swapped by the organiser).
    if (cut.campaignId && cut.timeline) {
      await renderAndUpload(cutId, Timeline.parse(cut.timeline), cut.campaignId, signal);
      return;
    }

    const quest = await store.getQuest(cut.questId);
    if (!quest) throw new Error("quest not found");
    const brand = quest.brand ?? DEFAULT_BRAND;

    const scored = (await store.listQuestSubmissions(quest.id)).filter(
      (s) => s.status === "SCORED" && s.analysis,
    );
    if (scored.length === 0) throw new Error("no scored clips for this quest yet");

    const byId = new Map(scored.map((s) => [s.id, s]));
    const rankedIds = await ai.rankClips(
      scored.map((s) => s.analysis!),
      quest,
    );
    const top = rankedIds
      .map((id) => byId.get(id))
      .filter((s) => s !== undefined)
      .slice(0, opts.maxCutClips ?? 8);
    if (top.length === 0) throw new Error("no brand-safe clips to use");

    const clipUrls: Record<string, string> = {};
    for (const s of top) clipUrls[s.id] = await files.playbackUrl(s.storagePath, CLIP_URL_TTL_SEC);

    const timeline = Timeline.parse(
      await ai.buildTimeline(
        quest,
        top.map((s) => s.analysis!),
        brand,
        clipUrls,
      ),
    );
    if (timeline.clips.length === 0) throw new Error("timeline has no clips");
    signal.throwIfAborted();
    await store.updateCut(cutId, { timeline });
    await renderAndUpload(cutId, timeline, quest.id, signal);
  }

  async function renderAndUpload(cutId: string, timeline: Timeline, folder: string, signal: AbortSignal) {
    const mp4 = await renderer.renderCut(timeline, { signal });
    // Timed out or cancelled while rendering: do not resurrect a FAILED cut.
    if (signal.aborted || (await store.getCut(cutId))?.status !== "RENDERING") {
      await rm(mp4, { force: true });
      return;
    }
    let videoUrl: string;
    try {
      videoUrl = await files.uploadRender(mp4, `${folder}/${cutId}.mp4`);
    } catch (err) {
      // Keep the mp4 so a 3 minute render is not lost; say where it is.
      throw new Error(`${err instanceof Error ? err.message : err} (render kept at ${mp4})`);
    }
    await rm(mp4, { force: true });
    await store.updateCut(cutId, { status: "READY", videoUrl, error: null });
  }

  let pollTimer: NodeJS.Timeout | undefined;
  const enabled = opts.enabled !== false;

  return {
    enabled,
    enqueueSubmission(id: string): boolean {
      if (!enabled) return false;
      return clips.push(id, (signal) => processSubmission(id, signal));
    },
    enqueueCut(id: string): boolean {
      if (!enabled) return false;
      return cuts.push(id, (signal) => buildCut(id, signal));
    },
    /** Queue every PROCESSING clip and (optionally) RENDERING cut in the DB. */
    async recover(o: { cuts?: boolean } = {}): Promise<{ submissions: number; cuts: number }> {
      const subs = await store.listSubmissionsByStatus("PROCESSING");
      const added = subs.filter((s) => this.enqueueSubmission(s.id)).length;
      const rendering = o.cuts === false ? [] : await store.listCutsByStatus("RENDERING");
      const addedCuts = rendering.filter((c) => this.enqueueCut(c.id)).length;
      return { submissions: added, cuts: addedCuts };
    },
    /** Poll the DB so work created by other API instances is picked up. */
    startWorker(intervalMs = 5000): void {
      if (!enabled) return;
      const tick = async () => {
        try {
          const r = await this.recover();
          if (r.submissions || r.cuts) console.log(`[worker] queued ${r.submissions} clips, ${r.cuts} cuts`);
        } catch (e) {
          console.error("[worker] poll failed:", e instanceof Error ? e.message : e);
        }
        pollTimer = setTimeout(tick, intervalMs);
      };
      void tick();
    },
    stopWorker(): void {
      clearTimeout(pollTimer);
    },
    isCutQueued(id: string): boolean {
      return cuts.has(id);
    },
    async idle(): Promise<void> {
      await clips.idle();
      await cuts.idle();
    },
  };
}

export type Pipeline = ReturnType<typeof createPipeline>;
