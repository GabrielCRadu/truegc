import type { Quest, Submission } from "@truegc/contracts";
import { useRef, useState } from "react";
import { api, usePoll } from "./api";

const BADGE: Record<Submission["status"], string> = {
  UPLOADED: "bg-neutral-700",
  PROCESSING: "bg-amber-500/80 animate-pulse",
  SCORED: "bg-emerald-600",
  REJECTED: "bg-red-600",
};

export function Submissions({ quest }: { quest: Quest }) {
  const subs = usePoll(() => api.submissions(quest.id), quest.id);
  const people = usePoll(api.attendees, "attendees", 60_000);
  const [tab, setTab] = useState<"clips" | "rejected">("clips");
  const [openId, setOpenId] = useState<string>();
  const all = subs.data ?? [];
  const shown = all.filter((s) => (s.status === "REJECTED") === (tab === "rejected"));
  const open = all.find((s) => s.id === openId);
  const name = (id: string) => people.data?.find((u) => u.id === id)?.name ?? "Attendee";
  const rejected = all.filter((s) => s.status === "REJECTED").length;

  return (
    <section className="card">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h2 className="mr-auto text-lg font-bold">Submissions</h2>
        <button className={`btn-ghost ${tab === "clips" ? "bg-white/10" : ""}`} onClick={() => setTab("clips")}>
          Clips ({all.length - rejected})
        </button>
        <button className={`btn-ghost ${tab === "rejected" ? "bg-white/10" : ""}`} onClick={() => setTab("rejected")}>
          Rejected ({rejected})
        </button>
        <Upload questId={quest.id} attendeeId={people.data?.[0]?.id} onDone={subs.refresh} />
      </div>
      {subs.error && <p className="text-sm text-red-300">{subs.error}</p>}
      {subs.data && shown.length === 0 && <p className="text-sm text-neutral-400">Nothing here yet.</p>}

      {open && <Detail key={open.id} sub={open} quest={quest} who={name(open.attendeeId)} onClose={() => setOpenId(undefined)} />}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {shown.map((s) => (
          <button key={s.id} onClick={() => setOpenId(s.id)} className="cursor-pointer overflow-hidden rounded-xl border border-white/10 bg-black text-left hover:border-rose-400">
            {s.status === "UPLOADED" ? (
              <div className="aspect-[9/16]" />
            ) : (
              <video src={`${api.videoUrl(s.id)}#t=1`} preload="metadata" muted playsInline className="aspect-[9/16] w-full object-cover" />
            )}
            <div className="space-y-1 p-2 text-xs">
              <div className="flex items-center justify-between">
                <span className={`rounded-full px-2 py-0.5 font-semibold ${BADGE[s.status]}`}>{s.status}</span>
                {s.status === "SCORED" && <span className="text-xl font-black">{s.score}</span>}
              </div>
              <p className="text-neutral-400">{name(s.attendeeId)}</p>
              {s.status === "SCORED" && s.brandSafe === false && <p className="text-amber-300">not brand-safe</p>}
              {s.status === "REJECTED" && <p className="text-red-300">{s.rejectReason}</p>}
            </div>
          </button>
        ))}
      </div>
    </section>
  );
}

function Upload({ questId, attendeeId, onDone }: { questId: string; attendeeId?: string; onDone: () => void }) {
  const [state, setState] = useState<string>();
  const busy = state === "Uploading...";

  async function pick(file: File | undefined) {
    if (!file || !attendeeId) return;
    setState("Uploading...");
    try {
      await api.upload(questId, attendeeId, file);
      setState(undefined);
      onDone();
    } catch (err) {
      setState((err as Error).message);
    }
  }

  return (
    <>
      <label className={`btn ${busy || !attendeeId ? "pointer-events-none opacity-40" : ""}`}>
        {busy ? "Uploading..." : "Upload clip"}
        <input
          type="file"
          accept="video/mp4,video/quicktime"
          className="hidden"
          onChange={(e) => {
            void pick(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </label>
      {state && !busy && <span className="text-sm text-red-300">{state}</span>}
    </>
  );
}

function Detail({ sub, quest, who, onClose }: { sub: Submission; quest: Quest; who: string; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const a = sub.analysis;
  const seek = (sec: number) => {
    if (!video.current) return;
    video.current.currentTime = sec;
    void video.current.play().catch(() => {});
  };

  return (
    <div className="mb-4 grid gap-4 rounded-xl border border-rose-400/40 p-3 md:grid-cols-[260px_1fr]">
      <video ref={video} src={api.videoUrl(sub.id)} controls playsInline className="max-h-[460px] w-full rounded-lg bg-black" />
      <div className="space-y-3 text-sm">
        <div className="flex items-start gap-3">
          <div className="mr-auto">
            <p className="text-neutral-400">{who}</p>
            <p className="text-4xl font-black">{sub.score ?? "-"}</p>
          </div>
          <button className="btn-ghost" onClick={onClose}>
            Close
          </button>
        </div>
        {sub.rejectReason && <p className="text-red-300">Rejected: {sub.rejectReason}</p>}
        {a && (
          <>
            <p>{a.summary}</p>
            {!a.safety.brandSafe && <p className="text-amber-300">Not brand-safe{a.safety.reason ? `: ${a.safety.reason}` : ""}</p>}
            <ul className="space-y-2">
              {a.criteria.map((r) => (
                <li key={r.id}>
                  <button
                    disabled={r.evidenceSec === null}
                    onClick={() => seek(r.evidenceSec!)}
                    className="w-full rounded-lg bg-white/5 p-2 text-left enabled:cursor-pointer enabled:hover:bg-white/10"
                  >
                    <span className={r.passed ? "text-emerald-400" : "text-red-400"}>{r.passed ? "PASS" : "FAIL"}</span>{" "}
                    {quest.criteria.find((c) => c.id === r.id)?.description ?? r.id}
                    {r.evidenceSec !== null && <span className="ml-2 text-rose-300">at {r.evidenceSec.toFixed(1)}s</span>}
                    <span className="block text-neutral-400">{r.reason}</span>
                  </button>
                </li>
              ))}
            </ul>
            <p className="text-xs text-neutral-500">
              {a.quality.durationSec.toFixed(1)}s, blur {a.quality.blurScore.toFixed(0)}, black {Math.round(a.quality.blackRatio * 100)}%,{" "}
              {a.quality.loudnessLufs.toFixed(0)} LUFS
            </p>
          </>
        )}
      </div>
    </div>
  );
}
