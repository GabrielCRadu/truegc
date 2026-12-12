import type { Cut, Submission } from "@truegc/contracts";

export type AgentState = "idle" | "working" | "done" | "error";
export interface Agent {
  name: string;
  state: AgentState;
  note: string;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/**
 * The five pipeline steps, read from what the API already reports. Quality,
 * safety and criteria run as one job per clip, so they work at the same time.
 */
export function agentsFor(subs: Submission[], cut: Cut | undefined): Agent[] {
  const checking = subs.filter((s) => s.status === "PROCESSING").length;
  const analysed = subs.filter((s) => s.analysis);
  const badQuality = analysed.filter((s) => !s.analysis!.quality.ok).length;
  const seen = analysed.filter((s) => s.analysis!.quality.ok);
  const unsafe = seen.filter((s) => s.analysis!.safety.rejected || !s.analysis!.safety.brandSafe).length;
  const onTask = seen.filter((s) => s.analysis!.criteria.some((c) => c.passed)).length;
  const ranked = subs.filter((s) => s.status === "SCORED" && s.brandSafe !== false);
  const best = Math.max(0, ...ranked.map((s) => s.score ?? 0));

  const perClip = (name: string, done: number, note: string): Agent =>
    checking > 0
      ? { name, state: "working", note: `checking ${plural(checking, "clip")}` }
      : done > 0
        ? { name, state: "done", note }
        : { name, state: "idle", note: "waiting for clips" };

  const editor: Agent =
    cut?.status === "RENDERING"
      ? { name: "Editor", state: "working", note: "rendering" }
      : cut?.status === "FAILED"
        ? { name: "Editor", state: "error", note: "render failed" }
        : cut?.status === "READY"
          ? { name: "Editor", state: "done", note: "video ready" }
          : cut?.status === "APPROVED"
            ? { name: "Editor", state: "done", note: "approved" }
            : { name: "Editor", state: "idle", note: cut ? "draft ready" : "no video yet" };

  return [
    perClip("Quality", analysed.length, `${badQuality} rejected`),
    perClip("Safety", seen.length, `${unsafe} flagged`),
    perClip("Criteria", seen.length, `${onTask} on task`),
    perClip("Ranking", ranked.length, `best ${best}`),
    editor,
  ];
}

