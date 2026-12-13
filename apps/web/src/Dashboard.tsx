import type { CampaignStage, CampaignType, Quest, Submission } from "@truegc/contracts";
import { useState } from "react";
import { api, usePoll } from "./api";
import { END_CARD_SEC } from "./Preview";
import { ClipDetails } from "./Review";
import { Team } from "./Team";
import { videoSrc } from "./Thumbnail";
import { clipsOf, loadAll, type CampaignData } from "./data";
import { Composer } from "./Composer";
import { Bar, ErrorText, Figure, Icon, Loader, Poster, useAction } from "./ui";

const STAGE: Record<CampaignStage, string> = { DRAFT: "Draft", FILMING: "Filming", READY: "Ready" };
const ORDER: CampaignStage[] = ["FILMING", "READY", "DRAFT"];
const typeName = (t: CampaignType) => (t === "single" ? "Single video" : "Multi-cut");
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function StageChip({ stage }: { stage: CampaignStage }) {
  return <span className={stage === "READY" ? "chip-solid" : "chip"}>{STAGE[stage]}</span>;
}

export function Dashboard() {
  const all = usePoll(loadAll, "overview", 8000);
  const [picked, setPicked] = useState<string>();
  const [details, setDetails] = useState<{ sub: Submission; quest: Quest }>();
  const data = [...(all.data ?? [])].sort((a, b) => ORDER.indexOf(a.campaign.stage) - ORDER.indexOf(b.campaign.stage));
  const current = data.find((d) => d.campaign.id === picked) ?? data.find((d) => clipsOf(d).length) ?? data[0];

  // What the organiser should act on, most urgent first.
  const todo = data.flatMap(({ campaign: c, subs, cuts }) => {
    const review = `#/campaign/${c.id}/review`;
    const out: { text: string; href: string }[] = [];
    const name = data.length > 1 ? `${c.name}: ` : "";
    const clips = subs.flat();
    const flagged = clips.filter((s) => s.status === "SCORED" && s.brandSafe === false).length;
    const rejected = clips.filter((s) => s.status === "REJECTED").length;
    const empty = c.quests.filter((q, i) => q.status !== "DRAFT" && !subs[i]!.some((s) => s.status === "SCORED")).length;
    if (cuts[0]?.status === "FAILED") out.push({ text: `${name}Render failed`, href: review });
    if (cuts[0]?.status === "READY") out.push({ text: `${name}Video waits for approval`, href: review });
    if (flagged) out.push({ text: `${name}${plural(flagged, "clip")} not brand-safe`, href: review });
    if (rejected) out.push({ text: `${name}${plural(rejected, "clip")} rejected`, href: review });
    if (c.stage === "DRAFT") out.push({ text: `${name}Not published`, href: `#/campaign/${c.id}` });
    else if (empty) out.push({ text: `${name}${plural(empty, "quest")} without a good clip`, href: `#/campaign/${c.id}` });
    return out;
  });

  if (!all.data && !all.error) return <Loader />;

  return (
    <>
      <h1 className="title">Control panel</h1>
      <div className="space-y-3.5">
        <ErrorText>{all.error}</ErrorText>

        {current && (
          <>
            <div className="grid gap-3.5 lg:grid-cols-3">
              <CampaignSummary data={current} />
              <LatestVideo key={current.campaign.id} data={current} onChange={all.refresh} />
              <section className="card">
                <h2 className="mb-2 text-lg">To do</h2>
                {todo.length === 0 && <p className="text-muted py-3">Nothing waiting.</p>}
                {todo.slice(0, 3).map((t) => (
                  <a key={t.text} href={t.href} className="row hover:text-muted">
                    <span className="truncate">{t.text}</span>
                    <Icon name="chevron" />
                  </a>
                ))}
              </section>
            </div>
            <Team key={current.campaign.id} data={current} onOpen={(sub, quest) => setDetails({ sub, quest })} />
          </>
        )}

        {all.data && (
          <div className="flex flex-wrap justify-center gap-2 pt-1">
            {data.length > 1 &&
              data.map(({ campaign: c }) => (
                <button key={c.id} aria-pressed={c.id === current?.campaign.id} className={c.id === current?.campaign.id ? "btn" : "btn-ghost"} onClick={() => setPicked(c.id)}>
                  {c.name}
                </button>
              ))}
            <a href="#/campaigns" className={data.length > 1 ? "btn-ghost" : "btn"}>
              <Icon name="plus" />
              New campaign
            </a>
          </div>
        )}
      </div>
      {details && <ClipDetails sub={details.sub} quest={details.quest} editHref={current && `#/campaign/${current.campaign.id}/review`} onClose={() => setDetails(undefined)} />}
    </>
  );
}

function CampaignSummary({ data }: { data: CampaignData }) {
  const c = data.campaign;
  const clips = clipsOf(data);
  const good = clips.filter((s) => s.status === "SCORED" && s.brandSafe !== false).length;
  return (
    <a href={`#/campaign/${c.id}`} className="card flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <StageChip stage={c.stage} />
        <span className="text-muted text-[13px]">
          {typeName(c.type)} · {plural(c.quests.length, "quest")}
        </span>
      </div>
      <Figure value={clips.length} unit={`clips · ${good} usable`} />
      <Bar pct={clips.length ? Math.round((good / clips.length) * 100) : 0} label="Usable clips" />
      <span className="mt-auto flex items-center justify-between gap-3 text-lg font-medium">
        <span className="truncate">{c.name}</span>
        <Icon name="arrow" />
      </span>
    </a>
  );
}

function LatestVideo({ data, onChange }: { data: CampaignData; onChange: () => void }) {
  const { campaign: c, cuts } = data;
  const { busy, error, run } = useAction();
  const review = `#/campaign/${c.id}/review`;
  const made = cuts.filter((x) => x.videoUrl);
  const cut = made[0];
  const rendering = cuts[0]?.status === "RENDERING";
  const t = cut?.timeline;
  const seconds = t ? Math.round(t.clips.reduce((sum, x) => sum + x.endSec - x.startSec, 0) + (t.options?.endCard === false ? 0 : END_CARD_SEC)) : 0;

  return (
    <section className="card flex gap-4 !p-[18px]">
      <a href={review} aria-label="Open the video" className="relative grid h-[178px] w-[100px] shrink-0 place-items-center overflow-hidden rounded-[14px] bg-[linear-gradient(180deg,#3a4670,#0d1228)]">
        {cut && (t?.thumbnail ? <img src={t.thumbnail.url} alt="" className="absolute inset-0 h-full w-full object-cover" /> : <video src={`${videoSrc(cut)}#t=1`} muted preload="metadata" className="absolute inset-0 h-full w-full object-cover" />)}
        <span className="relative">
          <Icon name="play" />
        </span>
      </a>
      <div className="flex min-w-0 flex-col items-start gap-2.5">
        <span className="chip">{rendering ? "Rendering..." : !cut ? "No video yet" : cut.status === "APPROVED" ? "Approved" : "Waiting for approval"}</span>
        {cut && <Figure value={seconds} unit={`sec · V${made.length}`} />}
        <ErrorText>{error}</ErrorText>
        <div className="mt-auto flex flex-wrap gap-2">
          {cut?.status === "READY" && (
            <button className="btn" disabled={busy} onClick={() => void run(async () => (await api.approve(cut.id), onChange()))}>
              Approve
            </button>
          )}
          <a className="btn-ghost" href={review}>
            {cut ? "Export" : "Review"}
          </a>
        </div>
      </div>
    </section>
  );
}

const CUT: Record<string, string> = { DRAFT: "Draft", RENDERING: "Rendering", READY: "Waiting for approval", APPROVED: "Approved", FAILED: "Failed" };

/** Launch a campaign on the page, and below it the library of every campaign with its status. */
export function Campaigns() {
  const all = usePoll(loadAll, "overview", 8000);
  if (!all.data && !all.error) return <Loader />;
  const rows = [...(all.data ?? [])].sort((a, b) => ORDER.indexOf(a.campaign.stage) - ORDER.indexOf(b.campaign.stage));
  return (
    <>
      <h1 className="title">Campaigns</h1>
      <div className="space-y-10">
        <Composer />
        <section aria-labelledby="library">
          <h2 id="library" className="eyebrow mb-3">
            Library
          </h2>
          <ErrorText>{all.error}</ErrorText>
          <div className="border-line overflow-x-auto rounded-2xl border">
            <table className="w-full min-w-[760px] text-left text-[15px]">
              <thead className="text-muted border-line border-b text-[13px]">
                <tr>
                  {["Campaign", "Type", "Sidequests", "Clips", "Video", "Status", ""].map((h) => (
                    <th key={h} className="px-4 py-3 font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((d) => {
                  const c = d.campaign;
                  const clips = clipsOf(d);
                  const good = clips.filter((s) => s.status === "SCORED" && s.brandSafe !== false).length;
                  const cut = d.cuts[0];
                  return (
                    <tr key={c.id} className="border-line cursor-pointer border-b transition-colors last:border-0 hover:bg-white/5" onClick={() => (location.hash = `#/campaign/${c.id}`)}>
                      <td className="px-4 py-3">
                        <a href={`#/campaign/${c.id}`} className="flex items-center gap-3 font-medium" onClick={(e) => e.stopPropagation()}>
                          <Poster campaign={c} className="h-9 w-9 shrink-0 rounded-lg" />
                          <span className="truncate">{c.name}</span>
                        </a>
                      </td>
                      <td className="text-muted px-4 py-3">{typeName(c.type)}</td>
                      <td className="px-4 py-3 tabular-nums">{c.quests.length}</td>
                      <td className="px-4 py-3 tabular-nums">
                        {good}
                        <span className="text-muted"> / {clips.length}</span>
                      </td>
                      <td className={`px-4 py-3 ${cut?.status === "FAILED" ? "text-bad" : cut ? "" : "text-muted"}`}>{cut ? CUT[cut.status] ?? cut.status : "None yet"}</td>
                      <td className="px-4 py-3">
                        <StageChip stage={c.stage} />
                      </td>
                      <td className="text-muted px-4 py-3">
                        <Icon name="arrow" />
                      </td>
                    </tr>
                  );
                })}
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={7} className="text-muted px-4 py-10 text-center">
                      No campaigns yet. Launch the first one above.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </>
  );
}
