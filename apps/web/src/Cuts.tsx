import type { Cut, Quest } from "@truegc/contracts";
import { useState } from "react";
import { api, usePoll } from "./api";

export function CutPanel({ quest }: { quest: Quest }) {
  const cuts = usePoll(() => api.cuts(quest.id), quest.id, 3000);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const cut: Cut | undefined = cuts.data?.[0];
  const rendering = cut?.status === "RENDERING";

  async function act(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(undefined);
    try {
      await fn();
      cuts.refresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card">
      <div className="mb-3 flex items-center gap-3">
        <h2 className="mr-auto text-lg font-bold">Branded cut</h2>
        <button className="btn" disabled={busy || rendering} onClick={() => act(() => api.buildCut(quest.id))}>
          {rendering ? "Rendering..." : "Build cut"}
        </button>
      </div>
      {(error ?? cuts.error) && <p className="text-sm text-red-300">{error ?? cuts.error}</p>}
      {!cut && <p className="text-sm text-neutral-400">No cut yet.</p>}
      {cut && (
        <div className="grid gap-4 md:grid-cols-[260px_1fr]">
          {cut.videoUrl ? (
            <video src={cut.videoUrl} controls playsInline className="aspect-[9/16] w-full rounded-lg bg-black" />
          ) : (
            <div className={`grid aspect-[9/16] place-items-center rounded-lg bg-black p-4 text-center text-sm ${rendering ? "animate-pulse" : "text-red-300"}`}>
              {rendering ? "Picking clips and rendering. This takes a few minutes." : cut.error}
            </div>
          )}
          <div className="space-y-3 text-sm">
            <p>
              Status: <span className="font-semibold">{cut.status}</span>
            </p>
            {cut.timeline && (
              <ol className="space-y-2">
                {cut.timeline.clips.map((c, i) => (
                  <li key={i} className="rounded-lg bg-white/5 p-2">
                    <span className="mr-2 font-semibold text-rose-300 uppercase">{c.role}</span>
                    {c.startSec.toFixed(1)}s - {c.endSec.toFixed(1)}s
                  </li>
                ))}
                {cut.timeline.captions.map((c, i) => (
                  <li key={`cap-${i}`} className="text-neutral-400">
                    Caption: "{c.text}"
                  </li>
                ))}
              </ol>
            )}
            <div className="flex gap-2">
              {cut.status === "READY" && (
                <button className="btn" disabled={busy} onClick={() => act(() => api.approveCut(cut.id))}>
                  Approve
                </button>
              )}
              {cut.status === "APPROVED" && cut.videoUrl && (
                <a className="btn" href={`${cut.videoUrl}${cut.videoUrl.includes("?") ? "&" : "?"}download=cut.mp4`}>
                  Download
                </a>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
