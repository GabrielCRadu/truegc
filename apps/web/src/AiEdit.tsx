import type { Campaign, Cut } from "@truegc/contracts";
import { useEffect, useState } from "react";
import { api, type EditJob } from "./api";
import { BrandSource, type BrandSourceValue } from "./BrandSource";
import { brandSettings } from "./brandSettings";
import { ErrorText } from "./ui";

/** Hands the cut to the Editor agent and follows what it is doing. */
export function AiEdit({ campaign, cut, onNewCut }: { campaign: Campaign; cut?: Cut; onNewCut: (id: string) => void }) {
  const s = campaign.settings;
  const [brief, setBrief] = useState("");
  const [brand, setBrand] = useState<BrandSourceValue>({ brandSource: s.brandSource ?? "template", website: s.website ?? "" });
  const [job, setJob] = useState<EditJob>();
  const [error, setError] = useState<string>();
  const [starting, setStarting] = useState(false);
  const running = job?.status === "RUNNING";
  const noManual = brand.brandSource === "manual" && !brand.manual && !s.manualUrl;

  useEffect(() => {
    if (job?.status !== "RUNNING") return;
    const timer = setInterval(async () => {
      try {
        const next = await api.editJob(job.id);
        setJob(next);
        if (next.status === "DONE" && next.cutId) onNewCut(next.cutId);
      } catch (e) {
        setJob(undefined);
        setError((e as Error).message);
      }
    }, 2000);
    return () => clearInterval(timer);
  }, [job?.id, job?.status]);

  async function start() {
    setError(undefined);
    setStarting(true);
    try {
      await api.updateCampaign(campaign.id, { settings: await brandSettings(brand, s.references) });
      setBrand((b) => ({ ...b, manual: undefined, icon: undefined, stories: undefined }));
      const base = cut?.timeline ? cut.id : (await api.draftCut(campaign.id)).id;
      setJob(await api.editCut(base, { brief: brief.trim() || undefined }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setStarting(false);
    }
  }

  const notes = cut?.timeline?.edit?.notes;
  return (
    <section className="space-y-2">
      <BrandSource value={brand} saved={s} disabled={starting || running} onChange={(patch) => setBrand((b) => ({ ...b, ...patch }))} />
      <textarea className="field w-full" rows={2} aria-label="Style wish for the editor" placeholder="The look you want" maxLength={600} value={brief} onChange={(e) => setBrief(e.target.value)} />
      <button className="btn w-full" disabled={starting || running || noManual} onClick={() => void start()}>
        {running ? "Editing..." : "Edit with AI"}
      </button>
      {job && job.status !== "DONE" && (
        <ol className="max-h-32 overflow-y-auto text-xs" aria-live="polite">
          {job.steps.map((step, i) => (
            <li key={i} className={i === job.steps.length - 1 && running ? "text-ink" : "text-muted"}>
              {step}
            </li>
          ))}
        </ol>
      )}
      {!running && notes && <p className="text-muted text-xs">{notes}</p>}
      <ErrorText>{error ?? (job?.status === "FAILED" ? job.error : undefined)}</ErrorText>
    </section>
  );
}
