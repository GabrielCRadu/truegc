import { useEffect, useState } from "react";
import { agentsFor, type Agent } from "./Agents";
import { api, usePoll } from "./api";
import { ROLE_NAME } from "./Campaign";
import { Character, COLOR, type Role } from "./Characters";
import { clipsOf, loadCampaign, type CampaignData } from "./data";
import { ErrorText } from "./ui";

const JOB: Record<Role, string> = {
  Quality: "Checks picture and sound",
  Safety: "Guards the brand",
  Criteria: "Checks the brief",
  Ranking: "Picks the best",
  Editor: "Cuts the video",
};
const STEP_MS = 2400;

export function Studio({ id }: { id?: string }) {
  const campaigns = usePoll(api.campaigns, "campaigns");
  const list = campaigns.data ?? [];
  const current = list.find((c) => c.id === id) ?? list.find((c) => c.stage !== "DRAFT") ?? list[0];

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-4xl">Studio</h1>
        <select aria-label="Campaign" className="field max-w-72" value={current?.id ?? ""} onChange={(e) => (location.hash = `#/studio/${e.target.value}`)}>
          {list.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
      <ErrorText>{campaigns.error}</ErrorText>
      {current && <Room key={current.id} load={() => loadCampaign(current)} id={current.id} />}
    </>
  );
}

function Room({ id, load }: { id: string; load: () => Promise<CampaignData> }) {
  const live = usePoll(load, id, 3000);
  // Replay walks the agents one by one through the real results; -1 is live.
  const [step, setStep] = useState(-1);
  useEffect(() => {
    if (step < 0) return;
    const t = setTimeout(() => setStep(step >= 4 ? -1 : step + 1), STEP_MS);
    return () => clearTimeout(t);
  }, [step]);

  const d = live.data;
  if (!d) return <ErrorText>{live.error}</ErrorText>;
  const cut = d.cuts[0];
  const real = agentsFor(clipsOf(d), cut);
  const agents: Agent[] = real.map((a, i) =>
    step < 0 ? a : i === step ? { ...a, state: "working", note: "replaying" } : i > step ? { ...a, state: "idle", note: "next" } : a,
  );
  const busy = agents.some((a) => a.state === "working");

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-muted text-sm font-semibold">{busy ? "Working" : "Standing by"}</p>
        <button className="btn-ghost" disabled={step >= 0} onClick={() => setStep(0)}>
          Replay
        </button>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
        {agents.map((a, i) => (
          <Station key={a.name} agent={a} wide={i > 2} />
        ))}
      </div>
      <CuttingTable data={d} rendering={agents[4]!.state === "working"} />
    </div>
  );
}

function Station({ agent, wide }: { agent: Agent; wide: boolean }) {
  const role = agent.name as Role;
  return (
    <section
      className={`card relative overflow-hidden border transition-colors ${wide ? "lg:col-span-3" : "lg:col-span-2"} ${agent.state === "working" ? "" : "border-transparent"}`}
      style={agent.state === "working" ? { borderColor: COLOR[role] } : undefined}
    >
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-xl">{role}</h2>
        <span className={`text-xs font-semibold ${agent.state === "working" ? "text-amber" : agent.state === "error" ? "text-bad" : "text-muted"}`}>{agent.note}</span>
      </div>
      <p className="text-muted text-xs">{JOB[role]}</p>
      <div className="mx-auto mt-2 max-w-56">
        {/* The key replays the entrance animation on every state change. */}
        <Character key={agent.state} role={role} state={agent.state} />
      </div>
    </section>
  );
}

/** The newest cut as the editor sees it: parts on a timeline, then the video. */
function CuttingTable({ data, rendering }: { data: CampaignData; rendering: boolean }) {
  const cut = data.cuts[0];
  const clips = cut?.timeline?.clips ?? [];
  const total = clips.reduce((s, c) => s + Math.max(0.1, c.endSec - c.startSec), 0);

  return (
    <section className="card grid gap-4 md:grid-cols-[1fr_180px]">
      <div className="space-y-3">
        <h2 className="text-xl">Cutting table</h2>
        <div className="relative flex h-24 gap-1">
          {clips.map((c, i) => {
            const role = data.campaign.quests.find((q) => q.id === c.questId)?.role ?? c.role;
            const sec = Math.max(0.1, c.endSec - c.startSec);
            return (
              <div key={i} className="bg-blue relative overflow-hidden rounded-lg" style={{ width: `${(sec / total) * 100}%` }}>
                <video src={`${api.videoUrl(c.submissionId)}#t=${c.startSec + 0.5}`} preload="metadata" muted playsInline className="h-full w-full object-cover opacity-70" />
                <span className="absolute bottom-1 left-2 text-xs font-semibold drop-shadow">
                  {ROLE_NAME[role]} {sec.toFixed(1)}s
                </span>
              </div>
            );
          })}
          {clips.length === 0 && <div className="border-line w-full rounded-lg border border-dashed" />}
          {rendering && <span className="playhead bg-ink absolute -inset-y-1 w-0.5" />}
        </div>
        <a className="btn-ghost" href={`#/campaign/${data.campaign.id}/review`}>
          Open review
        </a>
      </div>
      {cut?.videoUrl ? (
        <video src={cut.videoUrl} controls playsInline className="aspect-[9/16] w-full rounded-xl bg-black" />
      ) : (
        <div className="bg-base text-muted grid aspect-[9/16] place-items-center rounded-xl text-xs">{rendering ? "Rendering..." : "No video yet"}</div>
      )}
    </section>
  );
}
