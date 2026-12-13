import type { Campaign, Cut } from "@truegc/contracts";
import { useEffect, useState } from "react";
import { agentsFor, type Agent } from "./Agents";
import { AiEdit } from "./AiEdit";
import { api, usePoll } from "./api";
import { ambientOf, clipsOf, loadCampaign, renderVersion, type CampaignData } from "./data";
import { fontUrl, loadFonts, STYLES, type Style } from "./looks";
import { SequencePreview, type PreviewClip, type PreviewLook } from "./Preview";
import { StylePicker } from "./StylePicker";
import { Thumbnail, videoSrc } from "./Thumbnail";
import { Bar, ErrorText, Loader, Poster, useAction, useAmbient } from "./ui";

const STEP_MS = 2400;

export function Studio({ id }: { id?: string }) {
  const campaigns = usePoll(api.campaigns, "campaigns");
  const list = campaigns.data ?? [];
  const current = list.find((c) => c.id === id) ?? list.find((c) => c.stage !== "DRAFT") ?? list[0];

  return (
    <>
      <h1 className="sr-only">Studio</h1>
      <Stories list={list} current={current?.id} />
      <ErrorText>{campaigns.error}</ErrorText>
      {current && <Room key={current.id} id={current.id} load={() => loadCampaign(current)} />}
    </>
  );
}

/** Campaigns as a row of round covers. */
function Stories({ list, current }: { list: Campaign[]; current?: string }) {
  return (
    <nav aria-label="Campaigns" className="mb-6 flex justify-center-safe gap-4 overflow-x-auto pb-1">
      {list.map((c) => (
        <a key={c.id} href={`#/studio/${c.id}`} aria-current={c.id === current ? "true" : undefined} className="flex w-20 shrink-0 flex-col items-center gap-1.5">
          <span className={`rounded-full border-2 p-0.5 ${c.id === current ? "border-ink" : "border-line"}`}>
            <Poster campaign={c} className="h-14 w-14 rounded-full" />
          </span>
          <span className={`w-full truncate text-center text-xs font-semibold ${c.id === current ? "text-ink" : "text-muted"}`}>{c.name}</span>
        </a>
      ))}
    </nav>
  );
}

/** The clips of the version on screen; before the first render, the best clip of each quest. */
function sequenceOf(d: CampaignData, cut?: Cut) {
  return d.campaign.quests.flatMap((quest, i) => {
    const inCut = cut?.timeline?.clips.find((c) => c.questId === quest.id);
    const best = [...d.subs[i]!].filter((s) => s.status === "SCORED" && s.brandSafe !== false).sort((a, b) => (b.score ?? 0) - (a.score ?? 0))[0];
    const id = inCut?.submissionId ?? best?.id;
    if (!id) return [];
    const seg = inCut ?? best?.analysis?.bestSegment ?? { startSec: 0, endSec: 5 };
    const clip: PreviewClip = { id, startSec: seg.startSec, endSec: seg.endSec, caption: quest.said?.trim() || quest.title };
    return [{ ...clip, questId: quest.id }];
  });
}

function Room({ id, load }: { id: string; load: () => Promise<CampaignData> }) {
  const live = usePoll(load, `room:${id}`, 3000);
  const kit = usePoll(api.brandKit, "brand-kit", 10_000);
  const [style, setStyle] = useState<Style>();
  const [versionId, setVersionId] = useState<string>();
  const { busy, error, run } = useAction();
  // Replay walks the agents one by one through the real results; -1 is live.
  const [step, setStep] = useState(-1);
  useEffect(loadFonts, []);
  useEffect(() => {
    if (step < 0) return;
    const t = setTimeout(() => setStep(step >= 4 ? -1 : step + 1), STEP_MS);
    return () => clearTimeout(t);
  }, [step]);

  const d = live.data;
  useAmbient(d ? ambientOf(d.campaign, d.cuts) : null);
  if (!d) return live.error ? <ErrorText>{live.error}</ErrorText> : <Loader />;
  const c = d.campaign;
  const versions = d.cuts.filter((x) => x.videoUrl || x.status === "RENDERING").reverse();
  const rendering = versions.some((x) => x.status === "RENDERING");
  const playable = versions.filter((x) => x.videoUrl);
  const cut = playable.find((x) => x.id === versionId) ?? playable.at(-1);
  const sequence = sequenceOf(d, cut);

  const real = agentsFor(clipsOf(d), d.cuts[0]);
  const agents: Agent[] = real.map((a, i) =>
    step < 0 ? a : i === step ? { ...a, state: "working", note: "replaying" } : i > step ? { ...a, state: "idle", note: "next" } : a,
  );

  const look: PreviewLook = {
    font: style?.font ?? kit.data?.font ?? "Arial",
    primary: style?.primaryColor ?? c.settings.primaryColor,
    accent: style?.accentColor ?? c.settings.accentColor,
    logoUrl: kit.data?.logoUrl ?? null,
    ctaText: c.settings.ctaText,
    logoOverlay: c.settings.logoOverlay,
    captions: c.settings.captions,
    endCard: c.settings.endCard,
    clipAudio: c.settings.clipAudio,
  };
  const activeStyle =
    style?.name ?? STYLES.find((s) => s.font === kit.data?.font && s.primaryColor === c.settings.primaryColor.toLowerCase() && s.accentColor === c.settings.accentColor.toLowerCase())?.name;

  const render = () =>
    void run(async () => {
      if (style) {
        await api.updateCampaign(c.id, { settings: { primaryColor: style.primaryColor, accentColor: style.accentColor, transition: style.transition } });
        await api.saveBrandKit({ font: style.font, fontUrl: fontUrl(style.font) });
      }
      const wanted = Object.fromEntries(sequence.map((s) => [s.questId, { submissionId: s.id, startSec: s.startSec, endSec: s.endSec }]));
      await renderVersion(c.id, wanted);
      setStyle(undefined);
      setVersionId(undefined);
      kit.refresh();
      live.refresh();
    });

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[220px_minmax(0,1fr)_220px]">
      <article className="card mx-auto w-full max-w-md overflow-hidden !p-0 lg:order-2">
        <header className="flex items-center gap-3 px-4 py-3">
          <Poster campaign={c} className="h-9 w-9 rounded-full" />
          <div className="min-w-0">
            <h2 className="truncate">{c.name}</h2>
            <p className="text-muted text-xs">{rendering ? "Rendering..." : cut?.status === "APPROVED" ? "Approved" : cut ? "Waiting for approval" : "Not rendered yet"}</p>
          </div>
          <a className="text-muted hover:text-ink ml-auto text-sm font-semibold" href={`#/campaign/${c.id}/review`}>
            Edit
          </a>
        </header>

        <div className="px-3">
          {!style && cut?.videoUrl ? (
            <video key={cut.videoUrl} src={videoSrc(cut)} poster={cut.timeline?.thumbnail?.url} controls playsInline loop className="mx-auto aspect-[9/16] max-h-[56vh] w-full rounded-2xl bg-black" />
          ) : sequence.length ? (
            <SequencePreview clips={sequence} look={look} />
          ) : (
            <div className="bg-base text-muted grid aspect-[9/16] place-items-center rounded-2xl text-sm">No clips yet</div>
          )}
        </div>

        <div className="space-y-3 px-4 py-4">
          <div className="flex items-center gap-2">
            <button className="btn" disabled={busy || cut?.status !== "READY" || !!style} onClick={() => cut && void run(async () => (await api.approve(cut.id), live.refresh()))}>
              {cut?.status === "APPROVED" ? "Approved" : "Approve"}
            </button>
            <button className="btn-ghost" disabled={busy || rendering || !sequence.length} onClick={render}>
              {style ? `Render ${style.name}` : "Render"}
            </button>
            {cut?.videoUrl && (
              <a className="btn-ghost ml-auto" href={`${cut.videoUrl}${cut.videoUrl.includes("?") ? "&" : "?"}download=cut.mp4`} download="cut.mp4">
                Download
              </a>
            )}
          </div>
          {playable.length > 1 && (
            <div className="flex justify-center gap-2">
              {playable.map((v, i) => (
                <button key={v.id} aria-pressed={v.id === cut?.id} onClick={() => (setVersionId(v.id), setStyle(undefined))} className={`text-xs font-semibold ${v.id === cut?.id ? "text-ink" : "text-muted"}`}>
                  V{i + 1}
                </button>
              ))}
            </div>
          )}
          {cut?.timeline && <Thumbnail cut={cut} onChange={live.refresh} />}
          {sequence.length > 0 && <AiEdit campaign={c} cut={cut} onNewCut={(id) => (setVersionId(id), setStyle(undefined), live.refresh())} />}
          <StylePicker active={activeStyle} onPick={setStyle} />
          <ErrorText>{error ?? live.error}</ErrorText>
        </div>
      </article>

      <aside className="space-y-2 lg:order-1">
        <h2 className="text-lg">Sidequests</h2>
        {c.quests.map((q, i) => {
          const list = d.subs[i]!.filter((s) => s.status !== "UPLOADED");
          const checked = list.filter((s) => s.status !== "PROCESSING").length;
          return (
            <a key={q.id} href={`#/campaign/${c.id}/review`} className="card flex items-center justify-between gap-2 !rounded-2xl !p-3">
              <span className="truncate text-sm font-semibold">
                {i + 1}. {q.title}
              </span>
              <span className="text-muted text-xs tabular-nums">
                {checked}/{list.length}
              </span>
            </a>
          );
        })}
      </aside>

      <aside className="space-y-2 lg:order-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg">Team</h2>
          <button className="text-muted hover:text-ink text-xs font-semibold" disabled={step >= 0} onClick={() => setStep(0)}>
            Replay
          </button>
        </div>
        {agents.map((a) => (
          <section key={a.name} className={`card !rounded-2xl !p-3 ${a.state === "working" ? "!border-white" : ""}`}>
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-[15px]">{a.name}</h3>
              <p className={`truncate text-xs ${a.state === "working" ? "text-ink" : "text-muted"}`}>{a.note}</p>
            </div>
            <div className="mt-2">
              <Bar pct={a.state === "done" ? 100 : 0} label={a.name} active={a.state === "working"} />
            </div>
          </section>
        ))}
      </aside>
    </div>
  );
}
