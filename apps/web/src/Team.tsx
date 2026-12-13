// The five agents as a production line: one row per agent, one column per clip,
// so a person sees which clip stopped where.

import type { Cut, Quest, Submission } from "@truegc/contracts";
import { useEffect, useState } from "react";
import { agentsFor } from "./Agents";
import { ROLE_NAME } from "./Campaign";
import { clipsOf, type CampaignData } from "./data";
import { END_CARD_SEC } from "./Preview";
import { Icon } from "./ui";

type Mark = "pass" | "fail" | "skip" | "working";

const usable = (s: Submission) => s.status === "SCORED" && s.brandSafe !== false;

/** What the three checking agents said about one clip. */
function verdicts(s: Submission): Record<"Quality" | "Safety" | "Criteria", Mark> {
  const a = s.analysis;
  if (!a) {
    if (s.status === "PROCESSING") return { Quality: "working", Safety: "working", Criteria: "working" };
    return { Quality: s.status === "REJECTED" ? "fail" : "skip", Safety: "skip", Criteria: "skip" };
  }
  if (!a.quality.ok) return { Quality: "fail", Safety: "skip", Criteria: "skip" };
  return {
    Quality: "pass",
    Safety: a.safety.rejected || !a.safety.brandSafe ? "fail" : "pass",
    Criteria: a.safety.rejected || !a.criteria.length ? "skip" : a.criteria.every((c) => c.passed) ? "pass" : "fail",
  };
}

const WHAT = {
  Quality: "Shake, blur, light, sound",
  Safety: "Brand-safe check",
  Criteria: "Did they do the quest",
  Ranking: "Best clip per part",
  Editor: "Cuts the video",
} as const;

const REPLAY_MS = 900;

export function Team({ data, onOpen }: { data: CampaignData; onOpen: (s: Submission, q: Quest) => void }) {
  const { campaign: c, subs, cuts } = data;
  // -1 is live; otherwise the last row revealed.
  const [step, setStep] = useState(-1);
  useEffect(() => {
    if (step < 0) return;
    const timer = setTimeout(() => setStep(step >= 4 ? -1 : step + 1), REPLAY_MS);
    return () => clearTimeout(timer);
  }, [step]);

  const groups = c.quests.map((quest, i) => ({
    quest,
    clips: subs[i]!.filter((s) => s.status !== "UPLOADED"),
    best: subs[i]!.filter(usable).sort((a, b) => (b.score ?? 0) - (a.score ?? 0))[0]?.id,
  }));
  const clips = clipsOf(data);
  const agents = agentsFor(clips, cuts[0]);
  const count = (agent: "Quality" | "Safety" | "Criteria") => {
    const marks = clips.map((s) => verdicts(s)[agent]).filter((m) => m === "pass" || m === "fail");
    return `${marks.filter((m) => m === "pass").length}/${marks.length}`;
  };
  const top = Math.max(0, ...clips.filter(usable).map((s) => s.score ?? 0));

  const cut: Cut | undefined = cuts.find((x) => x.timeline);
  const parts = (cut?.timeline?.clips ?? []).map((x) => ({
    label: ROLE_NAME[c.quests.find((q) => q.id === x.questId)?.role ?? x.role],
    sec: x.endSec - x.startSec,
  }));
  if (cut?.timeline && cut.timeline.options?.endCard !== false) parts.push({ label: "End card", sec: END_CARD_SEC });
  const length = Math.round(parts.reduce((sum, p) => sum + p.sec, 0));

  const row = (i: number, name: keyof typeof WHAT, middle: React.ReactNode, value: string | number, unit: string) => {
    const agent = agents[i]!;
    return (
      <div key={name} className={`border-line grid grid-cols-[170px_minmax(0,1fr)_130px] items-center gap-4 border-t py-2 transition-opacity duration-500 ${step >= 0 && i > step ? "opacity-20" : ""}`}>
        <div>
          <h3 className="text-[17px]">{name}</h3>
          <p className={`text-xs ${agent.state === "working" ? "text-ink animate-pulse" : "text-muted"}`}>
            {agent.state === "working" || agent.state === "error" ? agent.note : WHAT[name]}
          </p>
        </div>
        {middle}
        <p className="flex items-baseline justify-end gap-2">
          <span className="num text-[34px]">{value}</span>
          <span className="text-muted text-xs">{unit}</span>
        </p>
      </div>
    );
  };

  const line = (cell: (s: Submission, q: Quest, best?: string) => React.ReactNode) => (
    <div className="flex gap-4">
      {groups.map((g) => (
        <div key={g.quest.id} className="flex gap-1.5" style={{ flex: `${Math.max(1, g.clips.length)} 1 0` }}>
          {g.clips.length === 0 && <span className="border-line h-14 flex-1 rounded-[10px] border border-dashed" />}
          {g.clips.map((s) => cell(s, g.quest, g.best))}
        </div>
      ))}
    </div>
  );

  const box = "grid h-14 min-w-0 flex-1 place-items-center rounded-[10px]";
  const check = (agent: "Quality" | "Safety" | "Criteria") =>
    line((s, q) => {
      const mark = verdicts(s)[agent];
      const look = {
        pass: "bg-white/10 hover:bg-white/20",
        fail: "bg-base/60 border border-white/70",
        skip: "border-line border border-dashed",
        working: "bg-white/10 animate-pulse",
      }[mark];
      return (
        <button key={s.id} className={`${box} ${look}`} onClick={() => onOpen(s, q)} aria-label={`${agent}: ${mark}, open clip`}>
          {mark === "pass" && <Icon name="check" />}
          {mark === "fail" && <Icon name="cross" />}
        </button>
      );
    });

  const ranking = line((s, q, best) =>
    s.status === "SCORED" ? (
      <button key={s.id} onClick={() => onOpen(s, q)} className={`${box} ${s.id === best ? "bg-ink text-navy" : "bg-white/10 hover:bg-white/20"}`} aria-label={`score ${s.score}, open clip`}>
        <span className="num text-2xl !font-normal">{s.score}</span>
      </button>
    ) : (
      <span key={s.id} className={`${box} border-line border border-dashed`} />
    ),
  );

  const timeline = parts.length ? (
    <a href={`#/campaign/${c.id}/review`} className="flex gap-[3px]" aria-label="Open the video">
      {parts.map((p, i) => (
        <span key={i} className={`flex h-14 min-w-0 items-center justify-between gap-2 rounded-lg px-3 ${p.label === "End card" ? "bg-base" : "bg-track"}`} style={{ flex: `${p.sec} 1 0` }}>
          <span className="truncate text-[13px] font-semibold">{p.label}</span>
          <span className="text-muted text-xs whitespace-nowrap">{Math.round(p.sec)} s</span>
        </span>
      ))}
    </a>
  ) : (
    <span className="border-line text-muted grid h-14 place-items-center rounded-lg border border-dashed text-xs">No video yet</span>
  );

  return (
    <section className="card !py-4">
      <div className="overflow-x-auto">
        <div style={{ minWidth: 340 + Math.max(10, clips.length) * 44 }}>
          <div className="grid grid-cols-[170px_minmax(0,1fr)_130px] items-center gap-4 pb-2">
            <h2 className="text-lg">Team</h2>
            <div className="flex gap-4">
              {groups.map((g) => (
                <p key={g.quest.id} className="text-muted min-w-0 truncate text-xs font-semibold" style={{ flex: `${Math.max(1, g.clips.length)} 1 0` }}>
                  {g.quest.role ? `${ROLE_NAME[g.quest.role]} · ` : ""}
                  {g.quest.title}
                </p>
              ))}
            </div>
            <button className="text-muted hover:text-ink justify-self-end text-[13px] font-medium" disabled={step >= 0} onClick={() => setStep(0)}>
              Replay
            </button>
          </div>
          {row(0, "Quality", check("Quality"), count("Quality"), "clips")}
          {row(1, "Safety", check("Safety"), count("Safety"), "safe")}
          {row(2, "Criteria", check("Criteria"), count("Criteria"), "done")}
          {row(3, "Ranking", ranking, top || "-", "top score")}
          {row(4, "Editor", timeline, length || "-", "sec")}
        </div>
      </div>
    </section>
  );
}
