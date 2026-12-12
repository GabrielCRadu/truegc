import type { Campaign, Cut, Quest, Submission, TimelineClip } from "@truegc/contracts";
import { useRef, useState } from "react";
import { api, usePoll } from "./api";
import { ROLE_NAME } from "./Campaign";
import { ErrorText, Modal, useAction } from "./ui";

const seconds = (c: TimelineClip) => Math.max(0.1, c.endSec - c.startSec);

export function Review({ id }: { id: string }) {
  const campaign = usePoll(() => api.campaign(id), id);
  const cuts = usePoll(() => api.cuts(id), `cuts-${id}`, 3000);
  const [part, setPart] = useState(0);
  const [details, setDetails] = useState<Submission>();
  const [preview, setPreview] = useState<string>();
  const [exporting, setExporting] = useState(false);
  const { busy, error, run } = useAction();

  const c = campaign.data;
  const cut: Cut | undefined = cuts.data?.[0];
  const clips = cut?.timeline?.clips ?? [];
  const selected = clips[Math.min(part, clips.length - 1)];
  // Without a draft the parts are picked from the quest list instead of the timeline.
  const quest = c?.quests.find((q) => q.id === selected?.questId) ?? c?.quests[part] ?? c?.quests[0];
  if (!c) return <ErrorText>{campaign.error}</ErrorText>;

  const single = c.type === "single";
  const rendering = cut?.status === "RENDERING";
  const editable = !!cut && !rendering && cut.status !== "APPROVED";
  const act = (fn: () => Promise<unknown>) =>
    void run(async () => {
      await fn();
      cuts.refresh();
    });
  const showRender = !preview && cut?.videoUrl;
  const shownId = preview ?? selected?.submissionId;

  return (
    <>
      <h1 className="text-center text-4xl">
        <a href={`#/campaign/${c.id}`} className="hover:underline">
          {c.name}
        </a>
      </h1>
      <div className="mt-4 mb-6 flex flex-wrap items-center justify-center gap-3">
        <button className="btn-ghost" disabled={busy || rendering} onClick={() => act(async () => (await api.draftCut(c.id), setPreview(undefined), setPart(0)))}>
          {cut ? "New draft" : "Create draft"}
        </button>
        {cut && editable && (
          <button className="btn" disabled={busy} onClick={() => act(async () => (await api.render(cut.id), setPreview(undefined)))}>
            Render
          </button>
        )}
        {cut?.status === "READY" && (
          <button className="btn" disabled={busy} onClick={() => act(() => api.approve(cut.id))}>
            Approve
          </button>
        )}
        {cut?.timeline && !rendering && (
          <button className="btn-ghost" onClick={() => setExporting(true)}>
            Export
          </button>
        )}
        {cut && <span className="text-muted text-sm font-semibold">{cut.status}</span>}
      </div>
      <div className="mb-3 text-center">
        <ErrorText>{error ?? cuts.error ?? cut?.error ?? undefined}</ErrorText>
      </div>

      {!cut && c.quests.length > 1 && (
        <div className="mb-4 flex flex-wrap justify-center gap-2">
          {c.quests.map((q, i) => (
            <button key={q.id} className={q.id === quest?.id ? "btn" : "btn-ghost"} onClick={() => (setPart(i), setPreview(undefined))}>
              {q.role ? ROLE_NAME[q.role] : q.title}
            </button>
          ))}
        </div>
      )}
      {quest && (
        <>
          <div className="grid gap-4 md:grid-cols-[1fr_300px]">
            <ClipBin
              quest={quest}
              usedId={selected?.submissionId}
              onPreview={setPreview}
              onDetails={setDetails}
            />
            <div className="space-y-2">
              {rendering ? (
                <div className="bg-card grid aspect-[9/16] animate-pulse place-items-center rounded-2xl text-sm">Rendering...</div>
              ) : !showRender && !shownId ? (
                <div className="bg-card aspect-[9/16] rounded-2xl" />
              ) : (
                <video
                  key={showRender ? cut.videoUrl : shownId}
                  src={showRender ? cut.videoUrl! : api.videoUrl(shownId!)}
                  controls
                  playsInline
                  className="aspect-[9/16] w-full rounded-2xl bg-black"
                />
              )}
              {preview && cut?.videoUrl && (
                <button className="btn-ghost w-full" onClick={() => setPreview(undefined)}>
                  Show final video
                </button>
              )}
            </div>
          </div>
          {!single && cut?.timeline && (
            <Timeline
              cut={cut}
              campaign={c}
              part={part}
              onPart={(i) => {
                setPart(i);
                setPreview(clips[i]!.submissionId);
              }}
            />
          )}
        </>
      )}

      {details && quest && (
        <ClipDetails
          sub={details}
          quest={quest}
          onClose={() => setDetails(undefined)}
          onUse={
            cut && editable && details.status === "SCORED" && details.id !== selected?.submissionId
              ? () =>
                  act(async () => {
                    await api.swap(cut.id, Math.min(part, clips.length - 1), { submissionId: details.id });
                    setPreview(details.id);
                    setDetails(undefined);
                  })
              : undefined
          }
          error={error}
        />
      )}
      {exporting && cut && (
        <Modal title="Export" onClose={() => setExporting(false)}>
          <div className="flex flex-col gap-2 text-center">
            {cut.videoUrl ? (
              <a className="btn" href={`${cut.videoUrl}${cut.videoUrl.includes("?") ? "&" : "?"}download=cut.mp4`} download="cut.mp4">
                AI edit (MP4)
              </a>
            ) : (
              <button className="btn" disabled>
                AI edit (MP4)
              </button>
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
    </>
  );
}

/** The quest's clips, best first; rejected ones stay visible at the end. */
function ClipBin({ quest, usedId, onPreview, onDetails }: { quest: Quest; usedId?: string; onPreview: (id: string) => void; onDetails: (s: Submission) => void }) {
  const subs = usePoll(() => api.submissions(quest.id), quest.id);
  const people = usePoll(api.attendees, "attendees", 60_000);
  const rank = (s: Submission) => (s.status === "SCORED" ? (s.score ?? 0) : s.status === "REJECTED" ? -2 : -1);
  const list = [...(subs.data ?? [])].filter((s) => s.status !== "UPLOADED").sort((a, b) => rank(b) - rank(a));

  return (
    <section className="card">
      <h2 className="mb-3 text-center text-lg">{quest.title}</h2>
      <ErrorText>{subs.error}</ErrorText>
      <div className="grid max-h-[520px] grid-cols-2 gap-3 overflow-y-auto sm:grid-cols-3 lg:grid-cols-4">
        {list.map((s) => (
          <div key={s.id} className={`bg-base overflow-hidden rounded-xl border ${s.id === usedId ? "border-ink" : "border-transparent"} ${s.status === "REJECTED" ? "opacity-55" : ""}`}>
            <button className="block w-full" onClick={() => onPreview(s.id)} aria-label="Preview">
              <video src={`${api.videoUrl(s.id)}#t=1`} preload="metadata" muted playsInline className="aspect-[9/16] w-full object-cover" />
            </button>
            <button className="flex w-full items-center justify-between gap-2 p-2 text-left text-xs" onClick={() => onDetails(s)}>
              <span className="text-muted truncate">{people.data?.find((u) => u.id === s.attendeeId)?.name ?? "Attendee"}</span>
              {s.status === "SCORED" ? (
                <span className={`font-display text-lg font-extrabold ${s.brandSafe === false ? "text-amber" : ""}`}>{s.score}</span>
              ) : (
                <span className={s.status === "REJECTED" ? "text-bad" : "text-amber animate-pulse"}>
                  {s.status === "REJECTED" ? "Rejected" : "Checking"}
                </span>
              )}
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}

function Timeline({ cut, campaign, part, onPart }: { cut: Cut; campaign: Campaign; part: number; onPart: (i: number) => void }) {
  const t = cut.timeline!;
  const total = t.clips.reduce((sum, c) => sum + seconds(c), 0);
  const track = (label: string, children: React.ReactNode) => (
    <div className="grid grid-cols-[90px_1fr] items-center gap-3">
      <span className="text-muted text-xs font-semibold">{label}</span>
      <div className="relative flex h-10 gap-0.5">{children}</div>
    </div>
  );
  const width = (sec: number) => ({ width: `${(sec / total) * 100}%` });
  const role = (c: TimelineClip) => campaign.quests.find((q) => q.id === c.questId)?.role ?? c.role;

  return (
    <section className="card mt-4 space-y-2">
      {track(
        "Captions",
        t.captions.map((c, i) => (
          <span
            key={i}
            className={`bg-cream absolute inset-y-1 truncate rounded px-2 text-xs leading-8 text-black ${t.options?.captions === false ? "opacity-30" : ""}`}
            style={{ left: `${(c.startSec / total) * 100}%`, ...width(c.endSec - c.startSec) }}
          >
            {c.text}
          </span>
        )),
      )}
      {track(
        "Video",
        t.clips.map((c, i) => (
          <button
            key={i}
            onClick={() => onPart(i)}
            aria-pressed={i === part}
            className={`bg-blue truncate rounded px-2 text-left text-xs font-semibold text-white ${i === part ? "ring-ink ring-2 ring-inset" : ""}`}
            style={width(seconds(c))}
          >
            {ROLE_NAME[role(c)]} {seconds(c).toFixed(1)}s
          </button>
        )),
      )}
      {track(
        "Clip audio",
        t.clips.map((c, i) => <span key={i} className={`bg-orange rounded ${t.options?.clipAudio === false ? "opacity-30" : ""}`} style={width(seconds(c))} />),
      )}
      {track("Music", <span className={`w-full rounded ${t.music ? "bg-amber" : "bg-base"}`} />)}
    </section>
  );
}

function ClipDetails({ sub, quest, onClose, onUse, error }: { sub: Submission; quest: Quest; onClose: () => void; onUse?: () => void; error?: string }) {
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
        <video ref={video} src={api.videoUrl(sub.id)} controls playsInline className="max-h-[440px] w-full rounded-xl bg-black" />
        <div className="space-y-3 text-sm">
          <p className="font-display text-5xl font-extrabold">{sub.score ?? "-"}</p>
          {sub.rejectReason && <p className="text-bad">{sub.rejectReason}</p>}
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
          <ErrorText>{error}</ErrorText>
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
