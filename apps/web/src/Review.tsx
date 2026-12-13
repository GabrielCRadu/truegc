import type { BrandKit, Campaign, Cut, Quest, Submission, Timeline as CutTimeline, TimelineClip } from "@truegc/contracts";
import { useEffect, useRef, useState } from "react";
import { api, usePoll } from "./api";
import { ROLE_NAME } from "./Campaign";
import { ambientOf, loadCampaign, renderVersion, type CampaignData } from "./data";
import { SequencePreview, type PreviewClip, type PreviewLook } from "./Preview";
import { Thumbnail, videoSrc } from "./Thumbnail";
import { ErrorText, Loader, Modal, PageHead, Progress, Segmented, SwitchRow, useAction, useAmbient } from "./ui";

const seconds = (c: TimelineClip) => Math.max(0.1, c.endSec - c.startSec);
const usable = (s: Submission) => s.status === "SCORED" && s.brandSafe !== false;
const rank = (s: Submission) => (usable(s) ? 1000 + (s.score ?? 0) : s.status === "SCORED" ? (s.score ?? 0) : s.status === "PROCESSING" ? -1 : -2);

export function Review({ id }: { id: string }) {
  const data = usePoll(async () => loadCampaign(await api.campaign(id)), `review:${id}`, 3000);
  const kit = usePoll(api.brandKit, "brand-kit", 10_000);
  useBrandFont(kit.data);
  useAmbient(data.data ? ambientOf(data.data.campaign, data.data.cuts) : null);
  if (!data.data) return data.error ? <ErrorText>{data.error}</ErrorText> : <Loader />;
  return <Editor data={data.data} kit={kit.data} error={data.error} refresh={data.refresh} />;
}

/** An uploaded brand font is loaded so the preview matches the render. */
function useBrandFont(kit?: BrandKit) {
  useEffect(() => {
    if (!kit?.fontUrl) return;
    void new FontFace(kit.font, `url("${kit.fontUrl}")`)
      .load()
      .then((face) => document.fonts.add(face))
      .catch(() => {});
  }, [kit?.font, kit?.fontUrl]);
}

function Editor({ data, kit, error: loadError, refresh }: { data: CampaignData; kit?: BrandKit; error?: string; refresh: () => void }) {
  const { campaign: c, subs, cuts } = data;
  const [picks, setPicks] = useState<Record<string, string>>({});
  // Titles changed since the shown version, by clip: a text, "" for none, null for the quest's own.
  const [titles, setTitles] = useState<Record<string, string | null>>({});
  // The campaign switch moves at once; the saved value takes over when it arrives.
  const [titlesOn, setTitlesOn] = useState<boolean>();
  const [shownCut, setShownCut] = useState<string>();
  const [view, setView] = useState<"preview" | "final">();
  const [jump, setJump] = useState<{ part: number }>();
  const [details, setDetails] = useState<{ sub: Submission; quest: Quest }>();
  const [exporting, setExporting] = useState(false);
  const { busy, error, run } = useAction();
  useEffect(() => {
    if (titlesOn === c.settings.captions) setTitlesOn(undefined);
  }, [titlesOn, c.settings.captions]);

  // Oldest first, so version numbers never change. Drafts nobody rendered are not versions.
  const versions = cuts.filter((x) => x.videoUrl || x.status === "RENDERING" || x.status === "FAILED").reverse();
  const cut: Cut | undefined = versions.find((x) => x.id === shownCut) ?? versions.at(-1);
  const rendering = versions.some((x) => x.status === "RENDERING");

  const parts = c.quests.map((quest, i) => {
    const list = subs[i]!.filter((s) => s.status !== "UPLOADED").sort((a, b) => rank(b) - rank(a));
    const inCut = cut?.timeline?.clips.find((x) => x.questId === quest.id)?.submissionId;
    const chosen = picks[quest.id] ?? inCut ?? list.find(usable)?.id;
    return { quest, list, inCut, chosen };
  });
  const all = parts.flatMap((p) => p.list);
  const analysed = all.filter((s) => s.status !== "PROCESSING").length;
  const ready = parts.filter((p) => p.chosen).length;
  const savedTitle = (id: string) => cut?.timeline?.clips.find((x) => x.submissionId === id)?.caption ?? null;
  const titleOf = (id: string) => (id in titles ? titles[id]! : savedTitle(id));
  const showTitles = titlesOn ?? c.settings.captions;
  const changed =
    (!!cut?.timeline && (cut.timeline.options?.captions ?? true) !== showTitles) ||
    parts.some((p) => p.chosen && p.inCut && p.chosen !== p.inCut) || Object.entries(titles).some(([id, v]) => v !== savedTitle(id) && parts.some((p) => p.chosen === id));
  const elapsed = useElapsed(rendering);

  // What the next render will contain: same trims as renderVersion uses.
  const sequence = parts.flatMap(({ quest, list, chosen }) => {
    const sub = list.find((s) => s.id === chosen);
    if (!sub) return [];
    const old = cut?.timeline?.clips.find((x) => x.submissionId === sub.id);
    const best = sub.analysis?.bestSegment ?? { startSec: 0, endSec: 5 };
    const clip: PreviewClip = { id: sub.id, startSec: old?.startSec ?? best.startSec, endSec: old?.endSec ?? best.endSec, caption: titleOf(sub.id) ?? (quest.said?.trim() || quest.title) };
    return [{ ...clip, quest }];
  });
  const shown = view ?? (cut?.videoUrl && !changed ? "final" : "preview");
  const final = shown === "final" && !!cut?.videoUrl;

  /** Show the preview and play it from the part of this quest. */
  function playPart(index: number) {
    setView("preview");
    setJump({ part: Math.max(0, index) });
  }

  function choose(questId: string, submissionId: string) {
    setPicks((p) => ({ ...p, [questId]: submissionId }));
    // Index among the parts that have a clip.
    playPart(parts.filter((p) => p.chosen || p.quest.id === questId).findIndex((p) => p.quest.id === questId));
  }

  // A new cut each time, so earlier versions stay playable.
  const render = () =>
    void run(async () => {
      const wanted = Object.fromEntries(sequence.map((x) => [x.quest.id, { submissionId: x.id, startSec: x.startSec, endSec: x.endSec, caption: titleOf(x.id) }]));
      const draft = await renderVersion(c.id, wanted);
      setShownCut(draft.id);
      setView(undefined);
      setPicks({});
      setTitles({});
      refresh();
    });

  const settings = { ...c.settings, captions: showTitles };

  function toggleTitles(on: boolean) {
    setTitlesOn(on);
    setView("preview");
    void run(async () => {
      try {
        await api.updateCampaign(c.id, { settings: { captions: on } });
        refresh();
      } catch (err) {
        setTitlesOn(undefined);
        throw err;
      }
    });
  }
  const song = kit?.assets.find((a) => a.id === settings.songAssetId);
  const look: PreviewLook = {
    font: kit?.font ?? "Bricolage Grotesque",
    primary: settings.primaryColor,
    accent: settings.accentColor,
    logoUrl: kit?.logoUrl ?? null,
    ctaText: settings.ctaText,
    logoOverlay: settings.logoOverlay,
    captions: settings.captions,
    endCard: settings.endCard,
    clipAudio: settings.clipAudio,
    ...(settings.music && song ? { music: { url: song.url, volume: settings.musicVolume } } : {}),
  };
  const starts = sequence.map((_, i) => sequence.slice(0, i).reduce((sum, x) => sum + x.endSec - x.startSec, 0));
  const draft: CutTimeline = {
    questId: sequence[0]?.quest.id ?? c.id,
    template: "hook-content-cta",
    clips: sequence.map((x) => ({ submissionId: x.id, url: api.videoUrl(x.id), startSec: x.startSec, endSec: x.endSec, role: x.quest.role ?? "content", questId: x.quest.id })),
    captions: sequence.flatMap((x, i) => (x.caption ? [{ text: x.caption, startSec: starts[i]!, endSec: starts[i]! + x.endSec - x.startSec }] : [])),
    brand: { primaryColor: look.primary, accentColor: look.accent, font: look.font, ctaText: look.ctaText },
    options: { logoOverlay: look.logoOverlay, captions: look.captions, endCard: look.endCard, clipAudio: look.clipAudio },
    ...(look.music ? { music: look.music } : {}),
  };
  const timeline = final ? cut.timeline : sequence.length ? draft : null;

  return (
    <div>
      <PageHead title={<a href={`#/campaign/${c.id}`} className="hover:underline">{c.name}</a>} meta="Review">
        {kit?.logoUrl && <img src={kit.logoUrl} alt="Brand logo" className="max-h-9" />}
      </PageHead>

      <section className="card mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Progress label="Analysis" done={analysed} total={all.length} active={analysed < all.length} />
        <Progress label="Clips chosen" done={ready} total={parts.length} />
        <Progress label="Render" done={!rendering && cut?.videoUrl ? 1 : 0} total={1} active={rendering} note={rendering ? elapsed : cut?.status === "FAILED" ? "Failed" : cut?.videoUrl ? "Done" : "-"} />
        <Progress label="Approval" done={cut?.status === "APPROVED" ? 1 : 0} total={1} note={cut?.status === "APPROVED" ? "Approved" : "Waiting"} />
      </section>
      <div className="mb-3">
        <ErrorText>{error ?? loadError ?? cut?.error ?? undefined}</ErrorText>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0 space-y-4">
          {parts.map((p, i) => (
            <Variants key={p.quest.id} n={i + 1} {...p} onChoose={(sid) => choose(p.quest.id, sid)} onDetails={(sub) => setDetails({ sub, quest: p.quest })} />
          ))}
        </div>

        <aside className="space-y-3 lg:sticky lg:top-4">
          <Segmented label="View" value={final ? "final" : "preview"} onChange={(v) => setView(v)} options={[{ value: "preview", label: "Preview" }, { value: "final", label: "Final video", disabled: !cut?.videoUrl }]} />
          {final ? (
            <video key={cut.videoUrl} src={videoSrc(cut)} poster={cut.timeline?.thumbnail?.url} controls playsInline className="mx-auto aspect-[9/16] max-h-[56vh] w-full rounded-2xl bg-black" />
          ) : sequence.length ? (
            <SequencePreview clips={sequence} look={look} jump={jump} />
          ) : (
            <div className="bg-card grid aspect-[9/16] place-items-center rounded-2xl text-sm">No clips yet</div>
          )}
          {versions.length > 0 && (
            <div className="flex items-center gap-3">
              <span className="eyebrow">Version</span>
              <Segmented label="Version" value={cut?.id ?? ""} onChange={(id) => (setShownCut(id), setView("final"), setPicks({}), setTitles({}))} options={versions.map((v, i) => ({ value: v.id, label: `${i + 1}${v.status === "APPROVED" ? " ✓" : v.status === "RENDERING" ? " ..." : ""}` }))} />
            </div>
          )}
          {cut?.timeline && <Thumbnail cut={cut} onChange={refresh} />}
          <SwitchRow label="Titles on clips" checked={showTitles} disabled={busy} onChange={toggleTitles} />
          <div className="grid grid-cols-2 gap-2">
            <button className="btn" disabled={busy || cut?.status !== "READY"} onClick={() => cut && void run(async () => (await api.approve(cut.id), refresh()))}>
              Approve
            </button>
            <button className="btn-ghost" disabled={!cut?.timeline || rendering} onClick={() => setExporting(true)}>
              Export
            </button>
            <button className="btn-ghost col-span-2" disabled={busy || rendering || ready === 0} onClick={render}>
              {changed ? "Render with changes" : "Render new version"}
            </button>
          </div>
        </aside>
      </div>

      {c.type !== "single" && timeline && <Timeline timeline={timeline} campaign={c} part={-1} onPart={playPart} />}

      {details && (
        <ClipDetails
          sub={details.sub}
          quest={details.quest}
          onClose={() => setDetails(undefined)}
          title={
            usable(details.sub)
              ? {
                  value: titleOf(details.sub.id),
                  fallback: details.quest.said?.trim() || details.quest.title,
                  off: !settings.captions,
                  onChange: (v) => {
                    setTitles((t) => ({ ...t, [details.sub.id]: v }));
                    setView("preview");
                  },
                }
              : undefined
          }
          onUse={usable(details.sub) ? () => (choose(details.quest.id, details.sub.id), setDetails(undefined)) : undefined}
        />
      )}
      {exporting && cut && (
        <Modal title="Export" onClose={() => setExporting(false)}>
          <div className="flex flex-col gap-2">
            {cut.videoUrl && (
              <a className="btn" href={`${cut.videoUrl}${cut.videoUrl.includes("?") ? "&" : "?"}download=cut.mp4`} download="cut.mp4">
                AI edit (MP4)
              </a>
            )}
            <a className="btn-ghost" href={api.exportUrl(cut.id, "raw")}>
              Raw clips (ZIP)
            </a>
            <a className="btn-ghost" href={api.exportUrl(cut.id, "resolve")}>
              DaVinci Resolve (FCPXML + clips)
            </a>
          </div>
        </Modal>
      )}
    </div>
  );
}

/** The API reports no render percentage, so show how long it has been running. */
function useElapsed(running: boolean) {
  const [sec, setSec] = useState(0);
  useEffect(() => {
    setSec(0);
    if (!running) return;
    const timer = setInterval(() => setSec((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [running]);
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
}

/** Every clip of one part, best first. Click one to put it in the next version. */
function Variants({ n, quest, list, chosen, onChoose, onDetails }: { n: number; quest: Quest; list: Submission[]; chosen?: string; onChoose: (id: string) => void; onDetails: (s: Submission) => void }) {
  const done = list.filter((s) => s.status !== "PROCESSING").length;
  return (
    <section className="card">
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <h2 className="text-lg">
          {n}. {quest.title}
        </h2>
        <span className="text-muted text-xs font-semibold">{quest.role ? ROLE_NAME[quest.role] : "Video"}</span>
        <div className="ml-auto w-40">
          <Progress label="Checked" done={done} total={list.length} active={done < list.length} />
        </div>
      </div>
      <div className="flex gap-3 overflow-x-auto pb-1">
        {list.map((s) => (
          <div key={s.id} className={`w-28 shrink-0 overflow-hidden rounded-xl border-2 ${s.id === chosen ? "border-ink" : "border-transparent"} ${usable(s) ? "" : "opacity-50"}`}>
            <button className="bg-base block w-full" aria-pressed={s.id === chosen} aria-label={`Use clip with score ${s.score ?? "none"}`} onClick={() => (usable(s) ? onChoose(s.id) : onDetails(s))}>
              {s.fileDeleted ? (
                <span className="text-muted grid aspect-[9/16] w-full place-items-center text-xs">Deleted</span>
              ) : (
                <video src={`${api.videoUrl(s.id)}#t=1`} preload="metadata" muted playsInline className="aspect-[9/16] w-full object-cover" />
              )}
            </button>
            <button className="bg-base flex w-full items-center justify-between gap-1 px-2 py-1.5 text-xs font-semibold" onClick={() => onDetails(s)}>
              <span className={usable(s) ? "" : s.status === "PROCESSING" ? "text-amber animate-pulse" : "text-bad"}>
                {s.status === "PROCESSING" ? "Checking" : usable(s) ? `${s.score}` : "Rejected"}
              </span>
              <span className="text-muted">Details</span>
            </button>
          </div>
        ))}
        {list.length === 0 && <p className="text-muted text-sm">No clips yet</p>}
      </div>
    </section>
  );
}

function Timeline({ timeline: t, campaign, part, onPart }: { timeline: CutTimeline; campaign: Campaign; part: number; onPart: (i: number) => void }) {
  const total = t.clips.reduce((sum, c) => sum + seconds(c), 0);
  const track = (label: string, off: boolean, children: React.ReactNode) => (
    <div className="grid grid-cols-[96px_1fr] items-center gap-3">
      <span className="eyebrow flex items-center gap-2">
        {label}
        {off && <span className="text-muted/70 normal-case tracking-normal">off</span>}
      </span>
      <div className={`relative flex h-9 gap-0.5 ${off ? "opacity-35" : ""}`}>{children}</div>
    </div>
  );
  const width = (sec: number) => ({ width: `${(sec / total) * 100}%` });
  const role = (c: TimelineClip) => campaign.quests.find((q) => q.id === c.questId)?.role ?? c.role;

  return (
    <section className="card mt-4 space-y-3">
      {track(
        "Video",
        false,
        t.clips.map((c, i) => (
          <button
            key={i}
            onClick={() => onPart(i)}
            aria-pressed={i === part}
            className={`bg-blue truncate rounded-md px-2 text-left text-xs font-semibold text-white ${i === part ? "ring-ink ring-2 ring-inset" : ""}`}
            style={width(seconds(c))}
          >
            {ROLE_NAME[role(c)]} {seconds(c).toFixed(1)}s
          </button>
        )),
      )}
      {track(
        "Titles",
        t.options?.captions === false,
        t.captions.map((c, i) => (
          <span key={i} className="bg-ink absolute inset-y-0 truncate rounded-md px-2 text-xs leading-9 font-medium text-black" style={{ left: `${(c.startSec / total) * 100}%`, ...width(c.endSec - c.startSec) }}>
            {c.text}
          </span>
        )),
      )}
      {track(
        "Clip audio",
        t.options?.clipAudio === false,
        t.clips.map((c, i) => <span key={i} className="rounded-md bg-white/30" style={width(seconds(c))} />),
      )}
      {track("Music", !t.music, <span className="w-full rounded-md bg-white/55" />)}
    </section>
  );
}

/** The words drawn over one clip: none, the quest's own, or the organiser's. */
interface ClipTitle {
  value: string | null;
  fallback: string;
  off: boolean; // captions are off for the whole campaign
  onChange: (value: string | null) => void;
}

function TitleFields({ value, fallback, off, onChange }: ClipTitle) {
  const shown = value !== "";
  return (
    <section>
      <SwitchRow label="Title on this clip" checked={shown} onChange={(on) => onChange(on ? null : "")} />
      {shown && <input className="field mt-2" aria-label="Title text" maxLength={80} value={value ?? ""} placeholder={fallback} onChange={(e) => onChange(e.target.value || null)} />}
      <p className="text-muted mt-2 text-xs">{off ? "Titles are off for this campaign, so none is drawn." : "Shows in the preview now and in the video at the next render."}</p>
    </section>
  );
}

export function ClipDetails({ sub, quest, onClose, onUse, title, editHref }: { sub: Submission; quest: Quest; onClose: () => void; onUse?: () => void; title?: ClipTitle; editHref?: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const a = sub.analysis;
  const seek = (sec: number) => {
    if (!video.current) return;
    video.current.currentTime = sec;
    void video.current.play().catch(() => {});
  };

  return (
    <Modal title="Clip details" onClose={onClose} wide>
      <div className="grid gap-4 sm:grid-cols-[220px_1fr]">
        {sub.fileDeleted ? (
          <p className="bg-base text-muted grid h-60 place-items-center rounded-xl p-4 text-center text-sm">Clip deleted, its place was given back.</p>
        ) : (
          <video ref={video} src={api.videoUrl(sub.id)} controls playsInline className="max-h-[440px] w-full rounded-xl bg-black" />
        )}
        <div className="space-y-3 text-sm">
          <p className="font-display text-5xl font-extrabold">{sub.score ?? "-"}</p>
          {sub.rejectReason && <p className="text-bad">{sub.rejectReason}</p>}
          {title && <TitleFields {...title} />}
          {editHref && (
            <a className="btn-ghost w-full" href={editHref}>
              Change title in review
            </a>
          )}
          {a && (
            <>
              <p>{a.summary}</p>
              {!a.safety.brandSafe && <p className="text-amber">Not brand-safe{a.safety.reason ? `: ${a.safety.reason}` : ""}</p>}
              <ul className="space-y-2">
                {a.criteria.map((r) => (
                  <li key={r.id}>
                    <button
                      disabled={r.evidenceSec === null}
                      onClick={() => seek(r.evidenceSec!)}
                      className="bg-base w-full rounded-xl p-2 text-left enabled:hover:bg-white/10"
                    >
                      <span className={r.passed ? "font-semibold" : "text-bad font-semibold"}>{r.passed ? "Pass" : "Fail"}</span>{" "}
                      {quest.criteria.find((q) => q.id === r.id)?.description ?? r.id}
                      {r.evidenceSec !== null && <span className="text-amber ml-2">{r.evidenceSec.toFixed(1)}s</span>}
                      <span className="text-muted block">{r.reason}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          {onUse && (
            <button className="btn w-full" onClick={onUse}>
              Use this clip
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
