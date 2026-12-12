// Job runner: clip processing and cut building, run in-process.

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
}

const CLIP_URL_TTL_SEC = 7 * 24 * 3600;

export function createPipeline(deps: PipelineDeps, opts: PipelineOptions = {}) {
  const { store, files, ai, renderer } = deps;
  const workDir = join(process.env.TRUEGC_TMP ?? join(tmpdir(), "truegc"), "clips");

  const clips = new JobQueue(
    "clips",
    opts.clipConcurrency ?? 2,
    opts.clipTimeoutMs ?? 180_000,
    async (id) => {
      await store.updateSubmission(id, {
        status: "REJECTED",
        rejectReason: "processing error",
        score: null,
        brandSafe: null,
      });
    },
  );

  // Rendering is CPU heavy: one at a time.
  const cuts = new JobQueue("cuts", 1, opts.renderTimeoutMs ?? 600_000, async (id, err) => {
    await store.updateCut(id, {
      status: "FAILED",
      error: err instanceof Error ? err.message : String(err),
    });
  });

  async function processSubmission(id: string): Promise<void> {
    const sub = await store.getSubmission(id);
    if (!sub) return;
    const quest = await store.getQuest(sub.questId);
    if (!quest) throw new Error(`quest ${sub.questId} not found`);

    const local = join(workDir, `${id}${extname(sub.storagePath) || ".mp4"}`);
    try {
      await files.downloadUpload(sub.storagePath, local);
      const analysis = Analysis.parse(await ai.analyzeClip(local, quest, id));

      // A timed-out job may finish late: never overwrite its REJECTED state.
      const current = await store.getSubmission(id);
      if (current?.status !== "PROCESSING") return;

      if (!analysis.quality.ok) {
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

  async function buildCut(cutId: string): Promise<void> {
    const cut = await store.getCut(cutId);
    if (!cut) return;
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
    await store.updateCut(cutId, { timeline });

    const mp4 = await renderer.renderCut(timeline);
    try {
      const videoUrl = await files.uploadRender(mp4, `${quest.id}/${cutId}.mp4`);
      await store.updateCut(cutId, { status: "READY", videoUrl, error: null });
    } finally {
      await rm(mp4, { force: true });
    }
  }

  return {
    enqueueSubmission(id: string): boolean {
      return clips.push(id, () => processSubmission(id));
    },
    enqueueCut(id: string): boolean {
      return cuts.push(id, () => buildCut(id));
    },
    /** Re-queue work left unfinished by a previous run. */
    async recover(opts: { cuts?: boolean } = {}): Promise<{ submissions: number; cuts: number }> {
      const subs = await store.listSubmissionsByStatus("PROCESSING");
      subs.forEach((s) => this.enqueueSubmission(s.id));
      const rendering = opts.cuts === false ? [] : await store.listCutsByStatus("RENDERING");
      rendering.forEach((c) => this.enqueueCut(c.id));
      return { submissions: subs.length, cuts: rendering.length };
    },
    async idle(): Promise<void> {
      await clips.idle();
      await cuts.idle();
    },
  };
}

export type Pipeline = ReturnType<typeof createPipeline>;
