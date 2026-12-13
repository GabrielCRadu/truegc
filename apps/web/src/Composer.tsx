import type { QuestRole } from "@truegc/contracts";
import { useState, type FormEvent } from "react";
import { api, usePoll } from "./api";
import { BrandSource, type BrandSourceValue } from "./BrandSource";
import { brandSettings } from "./brandSettings";
import { QUEST_FIELDS, ROLE_NAME } from "./Campaign";
import { DEFAULT_LIMITS, LimitFields, limitsBody } from "./Limits";
import { FONTS, fontUrl, type Style } from "./looks";
import { StylePicker } from "./StylePicker";
import { ErrorText, FileButton, useAction } from "./ui";

const LAYOUTS: Record<number, (QuestRole | null)[]> = {
  1: [null],
  2: ["hook", "content"],
  3: ["hook", "content", "cta"],
  4: ["hook", "content", "content", "cta"],
  5: ["hook", "content", "content", "content", "cta"],
  6: ["hook", "content", "content", "content", "content", "cta"],
};
const COLUMNS: Record<number, string> = { 1: "", 2: "md:grid-cols-2", 3: "lg:grid-cols-3", 4: "md:grid-cols-2 xl:grid-cols-4", 5: "md:grid-cols-2 xl:grid-cols-3", 6: "md:grid-cols-2 xl:grid-cols-3" };
const EMPTY = { title: "", visible: "", said: "", avoid: "", ...DEFAULT_LIMITS };
const MAX_QUESTS = Object.keys(LAYOUTS).length;

/** Build and launch a campaign on the page: campaign, look and sidequests as panels. */
export function Composer() {
  const [name, setName] = useState("");
  const [cover, setCover] = useState<File>();
  const [count, setCount] = useState(3);
  const [quests, setQuests] = useState(() => Array.from({ length: MAX_QUESTS }, () => EMPTY));
  const { busy, error, run } = useAction();
  // The brand kit is the organiser's default; colours and call to action can differ per campaign.
  const kit = usePoll(api.brandKit, "brand-kit", 30_000);
  const [brand, setBrand] = useState<{ primaryColor?: string; accentColor?: string; ctaText?: string; font?: string; transition?: Style["transition"]; style?: string }>({});
  const setLook = (patch: typeof brand) => setBrand((b) => ({ ...b, ...patch }));
  const [source, setSource] = useState<BrandSourceValue>({ brandSource: "template", website: "" });
  const primaryColor = brand.primaryColor ?? kit.data?.primaryColor ?? "#000000";
  const accentColor = brand.accentColor ?? kit.data?.accentColor ?? "#ffffff";
  const ctaText = brand.ctaText ?? "Join the quest";
  const font = brand.font ?? kit.data?.font ?? "Arial";
  const roles = LAYOUTS[count]!;
  const set = (i: number, patch: Partial<typeof EMPTY>) => setQuests((all) => all.map((q, j) => (j === i ? { ...q, ...patch } : q)));
  const ready = !!name.trim() && roles.every((_, i) => quests[i]!.title.trim()) && (source.brandSource === "template" || !!source.manual);

  function submit(e: FormEvent) {
    e.preventDefault();
    void run(async () => {
      const coverUrl = cover ? await api.uploadFile("cover", cover) : null;
      const c = await api.createCampaign({ name: name.trim(), type: count === 1 ? "single" : "multi", coverUrl });
      try {
        await api.updateCampaign(c.id, { settings: await brandSettings(source) });
        // Without a loaded kit the campaign keeps the defaults the API gave it.
        if (kit.data) {
          await api.updateCampaign(c.id, { settings: { primaryColor, accentColor, ctaText: ctaText.trim() || "Join the quest", ...(brand.transition ? { transition: brand.transition } : {}) } });
          // The font is the organiser's, shared by all campaigns.
          if (font !== kit.data.font) await api.saveBrandKit({ font, fontUrl: fontUrl(font) });
        }
        for (const [i, role] of roles.entries()) {
          const q = quests[i]!;
          await api.addQuest(c.id, {
            title: q.title.trim(),
            role,
            visible: q.visible.trim() || null,
            said: q.said.trim() || null,
            avoid: q.avoid.trim() || null,
            ...limitsBody(q),
          });
        }
        await api.publish(c.id);
        location.hash = `#/campaign/${c.id}`;
      } catch (err) {
        // The campaign exists: finish it on its page instead of creating a second one.
        console.warn(`campaign saved as draft: ${(err as Error).message}`);
        location.hash = `#/campaign/${c.id}`;
      }
    });
  }

  return (
    <form onSubmit={submit} className="space-y-4" aria-label="New campaign">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <section className="card flex flex-col gap-4">
          <h2 className="eyebrow">Campaign</h2>
          <label className="label">
            Name
            <input className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder="Hackstage 2026" required />
          </label>
          <div className="label">
            Sidequests
            <div className="flex gap-2">
              {Object.keys(LAYOUTS).map(Number).map((n) => (
                <button type="button" key={n} aria-pressed={count === n} onClick={() => setCount(n)} className={`${count === n ? "btn" : "btn-ghost text-ink"} !min-w-10 !px-0 w-11`}>
                  {n}
                </button>
              ))}
            </div>
            <span className="text-muted text-xs font-normal">{roles.map((r) => (r ? ROLE_NAME[r] : "Single video")).join("  >  ")}</span>
          </div>
          <div>
            <FileButton ghost label={cover ? cover.name : "Cover image"} accept="image/*" onPick={setCover} />
          </div>
        </section>

        <section className="card flex flex-col gap-4">
          <h2 className="eyebrow">Look</h2>
          <BrandSource value={source} onChange={(patch) => setSource((v) => ({ ...v, ...patch }))} />
          <StylePicker
            active={brand.style}
            onPick={(s) => setLook({ style: s.name, font: s.font, primaryColor: s.primaryColor, accentColor: s.accentColor, transition: s.transition })}
          />
          <div className="flex flex-wrap items-end gap-4">
            <label className="label">
              Primary
              <input type="color" className="h-10 w-14 cursor-pointer rounded-lg" value={primaryColor.toLowerCase()} onChange={(e) => setLook({ primaryColor: e.target.value })} />
            </label>
            <label className="label">
              Accent
              <input type="color" className="h-10 w-14 cursor-pointer rounded-lg" value={accentColor.toLowerCase()} onChange={(e) => setLook({ accentColor: e.target.value })} />
            </label>
            <label className="label">
              Font
              <select className="field" value={font} onChange={(e) => setLook({ font: e.target.value, style: undefined })}>
                {[...new Set([...FONTS.map((f) => f.name), font])].map((f) => (
                  <option key={f}>{f}</option>
                ))}
              </select>
            </label>
            <label className="label min-w-40 flex-1">
              Call to action
              <input className="field" value={ctaText} onChange={(e) => setLook({ ctaText: e.target.value })} />
            </label>
            {kit.data?.logoUrl && <img src={kit.data.logoUrl} alt="Logo" className="max-h-10" />}
            <FileButton
              ghost
              label={kit.data?.logoUrl ? "Change logo" : "Upload logo"}
              accept="image/png,image/jpeg,image/svg+xml,image/webp"
              disabled={busy}
              onPick={(f) => void run(async () => (await api.saveBrandKit({ logoUrl: await api.uploadFile("logo", f) }), kit.refresh()))}
            />
          </div>
        </section>
      </div>

      <div className={`grid gap-4 ${COLUMNS[count]}`}>
        {roles.map((role, i) => (
          <section key={i} className="card flex flex-col gap-3">
            <h2 className="eyebrow">
              Sidequest {i + 1}
              {role && <span className="text-ink"> · {ROLE_NAME[role]}</span>}
            </h2>
            <label className="label">
              Title
              <input className="field" placeholder="Sala e plină" value={quests[i]!.title} onChange={(e) => set(i, { title: e.target.value })} required />
            </label>
            {QUEST_FIELDS.map(([key, label, example]) => (
              <label key={key} className="label">
                {label}
                <input className="field" placeholder={example} value={quests[i]![key]} onChange={(e) => set(i, { [key]: e.target.value })} />
              </label>
            ))}
            <LimitFields value={quests[i]!} onChange={(patch) => set(i, patch)} />
          </section>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-end gap-4">
        <ErrorText>{error}</ErrorText>
        {!ready && !busy && <span className="text-muted text-[13px]">A name and a title for every sidequest are needed.</span>}
        <button className="btn min-w-40" disabled={busy || !ready}>
          {busy ? "Launching..." : "Launch campaign"}
        </button>
      </div>
    </form>
  );
}
