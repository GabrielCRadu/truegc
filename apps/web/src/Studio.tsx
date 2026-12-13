import type { Campaign, Cut } from "@truegc/contracts";
import { useEffect, useState } from "react";
import { agentsFor, type Agent } from "./Agents";
import { api, usePoll } from "./api";
import { ambientOf, clipsOf, loadCampaign, renderVersion, type CampaignData } from "./data";
import { fontUrl, loadFonts, STYLES, type Style } from "./looks";
import { SequencePreview, type PreviewClip, type PreviewLook } from "./Preview";
import { StylePicker } from "./StylePicker";
import { Thumbnail, videoSrc } from "./Thumbnail";
import { Bar, ErrorText, Loader, Poster, Segmented, SwitchRow, useAction, useAmbient } from "./ui";

const STEP_MS = 2400;
type Toggle = "music" | "logoOverlay" | "captions" | "endCard" | "clipAudio";

export function Studio({ id }: { id?: string }) {
  const campaigns = usePoll(api.campaigns, "campaigns");
  const list = campaigns.data ?? [];
  const current = list.find((c) => c.id === id) ?? list.find((c) => c.stage !== "DRAFT") ?? list[0];

  return (
    <>
      <h1 className="sr-only">Studio</h1>
      <ErrorText>{campaigns.error}</ErrorText>
      {current && <Room key={current.id} id={current.id} list={list} load={async () => loadCampaign(await api.campaign(current.id))} />}
    </>
  );
}

/** Campaigns as a list, the open one marked. */
function Campaigns({ list, current }: { list: Campaign[]; current: string }) {
  return (
    <nav aria-label="Campaigns" className="mb-6">
      <h2 className="eyebrow mb-1">Campaigns</h2>
      {list.map((c) => (
        <a key={c.id} href={`#/studio/${c.id}`} aria-current={c.id === current ? "true" : undefined} className={`row !justify-start ${c.id === current ? "text-ink" : "text-muted hover:text-ink"}`}>
          <Poster campaign={c} className="h-8 w-8 shrink-0 rounded-md" />
          <span className="truncate">{c.name}</span>
          {c.id === current && <span className="bg-ink ml-auto h-1.5 w-1.5 shrink-0 rounded-full" aria-hidden />}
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
    return [{ ...clip, caption: inCut?.caption ?? clip.caption, title: inCut?.caption, questId: quest.id }];
  });
}

function Room({ id, list, load }: { id: string; list: Campaign[]; load: () => Promise<CampaignData> }) {
  const live = usePoll(load, `room:${id}`, 3000);
  const kit = usePoll(api.brandKit, "brand-kit", 10_000);
  const [style, setStyle] = useState<Style>();
  const [versionId, setVersionId] = useState<string>();
  const [pending, setPending] = useState<Partial<Record<Toggle, boolean>>>({});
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
  const saved = d?.campaign.settings;
  useEffect(() => {
    if (!saved) return;
    setPending((p) => {
      const left = Object.entries(p).filter(([k, v]) => v !== undefined && saved[k as Toggle] !== v);
      return left.length === Object.keys(p).length ? p : Object.fromEntries(left);
    });
  }, [saved]);
  useAmbient(d ? ambientOf(d.campaign, d.cuts) : null);
  if (!d) return live.error ? <ErrorText>{live.error}</ErrorText> : <Loader />;
  // A switch moves as soon as it is clicked; the saved value takes over when it arrives.
  const c = { ...d.campaign, settings: { ...d.campaign.settings, ...Object.fromEntries(Object.entries(pending).filter(([, v]) => v !== undefined)) } };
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
      const wanted = Object.fromEntries(sequence.map((s) => [s.questId, { submissionId: s.id, startSec: s.startSec, endSec: s.endSec, caption: s.title ?? null }]));
      await renderVersion(c.id, wanted);
      setStyle(undefined);
      setVersionId(undefined);
      kit.refresh();
      live.refresh();
    });

  const status = rendering ? "Rendering..." : cut?.status === "APPROVED" ? "Approved" : cut ? "Waiting for approval" : "Not rendered yet";
  const save = (key: Toggle, value: boolean) => {
    setPending((p) => ({ ...p, [key]: value }));
    void run(async () => {
      try {
        await api.updateCampaign(c.id, { settings: { [key]: value } });
        live.refresh();
      } catch (err) {
        setPending((p) => ({ ...p, [key]: undefined }));
        throw err;
      }
    });
  };
  const toggle = (key: Toggle, label: string) => <SwitchRow key={key} label={label} checked={c.settings[key]} disabled={busy} onChange={(v) => save(key, v)} />;

  return (
    <div className="space-y-10">
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_390px_minmax(0,1fr)]">
        <aside className="order-2 lg:order-1">
          <Campaigns list={list} current={id} />
          <h2 className="eyebrow mb-1">Picture</h2>
          {toggle("logoOverlay", "Logo overlay")}
          {toggle("captions", "Titles on clips")}
          {toggle("endCard", "End card")}
          <h2 className="eyebrow mt-6 mb-3">Look</h2>
          <StylePicker active={activeStyle} onPick={setStyle} />
        </aside>

        <div className="order-1 mx-auto w-full max-w-[390px] space-y-4 lg:order-2">
          <header className="flex items-center gap-3">
            <Poster campaign={c} className="h-10 w-10 shrink-0 rounded-lg" />
            <div className="min-w-0">
              <h2 className="truncate text-lg">{c.name}</h2>
              <p className="text-muted text-xs">{status}</p>
            </div>
            <a className="btn-ghost ml-auto !min-h-8 !px-3 text-[13px]" href={`#/campaign/${c.id}/review`}>
              Open review
            </a>
          </header>

          {!style && cut?.videoUrl ? (
            <video key={cut.videoUrl} src={videoSrc(cut)} poster={cut.timeline?.thumbnail?.url} controls playsInline loop className="border-line aspect-[9/16] max-h-[68vh] w-full rounded-2xl border bg-black" />
          ) : sequence.length ? (
            <SequencePreview clips={sequence} look={look} />
          ) : (
            <div className="text-muted border-line grid aspect-[9/16] max-h-[48vh] place-items-center rounded-2xl border border-dashed text-sm">No clips yet</div>
          )}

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
            <div className="flex items-center gap-3">
              <span className="eyebrow">Version</span>
              <Segmented label="Version" value={cut?.id ?? ""} onChange={(id) => (setVersionId(id), setStyle(undefined))} options={playable.map((v, i) => ({ value: v.id, label: i + 1 }))} />
            </div>
          )}
          <ErrorText>{error ?? live.error}</ErrorText>
        </div>

        <aside className="order-3">
          <h2 className="eyebrow mb-1">Sound</h2>
          {toggle("music", "Music")}
          {toggle("clipAudio", "Clip audio")}
          <h2 className="eyebrow mt-6 mb-1">Sidequests</h2>
          <ul>
            {c.quests.map((q, i) => {
              const list = d.subs[i]!.filter((x) => x.status !== "UPLOADED");
              const checked = list.filter((x) => x.status !== "PROCESSING").length;
              return (
                <li key={q.id}>
                  <a href={`#/campaign/${c.id}/review`} className="row hover:text-muted !font-normal">
                    <span className="truncate">
                      <span className="text-muted mr-2 tabular-nums">{i + 1}</span>
                      {q.title}
                    </span>
                    <span className="text-muted text-[13px] tabular-nums">
                      {checked}/{list.length}
                    </span>
                  </a>
                </li>
              );
            })}
          </ul>
          {cut?.timeline && (
            <>
              <h2 className="eyebrow mt-6 mb-3">Thumbnail</h2>
              <Thumbnail cut={cut} onChange={live.refresh} />
            </>
          )}
        </aside>
      </div>

      <section className="card">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="eyebrow">Team</h2>
          <button className="text-muted hover:text-ink text-xs font-medium" disabled={step >= 0} onClick={() => setStep(0)}>
            Replay
          </button>
        </div>
        <div className="grid grid-cols-2 gap-x-5 gap-y-4 sm:grid-cols-3 xl:grid-cols-5">
          {agents.map((a) => (
            <div key={a.name}>
              <p className="text-[15px] font-medium">{a.name}</p>
              <p className={`mb-2 truncate text-xs ${a.state === "working" ? "text-ink" : "text-muted"}`}>{a.note}</p>
              <Bar pct={a.state === "done" ? 100 : 0} label={a.name} active={a.state === "working"} />
            </div>
          ))}
        </div>
      </section>

    </div>
  );
}
