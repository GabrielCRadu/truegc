import { BrandSource, type BrandSourceValue } from "./BrandSource";
import { brandSettings } from "./brandSettings";
import type { Campaign, CampaignStage, CampaignType, QuestRole } from "@truegc/contracts";
import { useState, type FormEvent } from "react";
import { api, usePoll } from "./api";
import { QUEST_FIELDS, ROLE_NAME } from "./Campaign";
import { clipsOf, loadAll } from "./data";
import { ErrorText, FileButton, Modal, Poster, useAction } from "./ui";
import { FONTS, fontUrl, type Style } from "./looks";
import { StylePicker } from "./StylePicker";

const STAGES: { stage: CampaignStage; label: string }[] = [
  { stage: "DRAFT", label: "Draft" },
  { stage: "FILMING", label: "Filming" },
  { stage: "READY", label: "Ready" },
];

const typeName = (t: CampaignType) => (t === "single" ? "Single video" : "Multi-cut");

function CampaignCard({ c }: { c: Campaign }) {
  return (
    <a href={`#/campaign/${c.id}`} className="bg-card block overflow-hidden rounded-2xl transition-transform hover:-translate-y-0.5">
      <Poster campaign={c} className="aspect-[16/10] w-full" />
      <div className="p-4">
        <h3 className="text-lg">{c.name}</h3>
        <p className="text-muted text-sm">
          {typeName(c.type)} · {c.quests.length} {c.quests.length === 1 ? "quest" : "quests"}
        </p>
      </div>
    </a>
  );
}

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export function Dashboard() {
  const all = usePoll(loadAll, "overview", 8000);
  const [creating, setCreating] = useState(false);
  const order: CampaignStage[] = ["FILMING", "READY", "DRAFT"];
  const data = [...(all.data ?? [])].sort((a, b) => order.indexOf(a.campaign.stage) - order.indexOf(b.campaign.stage));

  const clips = data.flatMap(clipsOf);
  const scored = clips.filter((s) => s.status === "SCORED");
  const videos = data.flatMap((d) => d.cuts.filter((c) => c.videoUrl).map((c) => ({ cut: c, name: d.campaign.name })));
  const stats = [
    { label: "Campaigns filming", value: data.filter((d) => d.campaign.stage === "FILMING").length },
    { label: "Clips received", value: clips.length },
    { label: "Creators", value: new Set(clips.map((s) => s.attendeeId)).size },
    { label: "Average score", value: scored.length ? Math.round(scored.reduce((s, x) => s + (x.score ?? 0), 0) / scored.length) : "-" },
    { label: "Brand-safe", value: scored.length ? `${Math.round((scored.filter((s) => s.brandSafe !== false).length / scored.length) * 100)}%` : "-" },
    { label: "Videos approved", value: data.reduce((n, d) => n + d.cuts.filter((c) => c.status === "APPROVED").length, 0) },
  ];

  // What the organiser should act on, most urgent first.
  const todo = data.flatMap(({ campaign: c, subs, cuts }) => {
    const review = `#/campaign/${c.id}/review`;
    const out: { text: string; href: string; tone: string }[] = [];
    const flagged = subs.flat().filter((s) => s.status === "SCORED" && s.brandSafe === false).length;
    const empty = c.quests.filter((q, i) => q.status !== "DRAFT" && !subs[i]!.some((s) => s.status === "SCORED")).length;
    if (cuts[0]?.status === "FAILED") out.push({ text: `${c.name}: render failed`, href: review, tone: "text-bad" });
    if (cuts[0]?.status === "READY") out.push({ text: `${c.name}: video waits for approval`, href: review, tone: "text-amber" });
    if (flagged) out.push({ text: `${c.name}: ${flagged} not brand-safe`, href: review, tone: "text-amber" });
    if (c.stage === "DRAFT") out.push({ text: `${c.name}: not published`, href: `#/campaign/${c.id}`, tone: "" });
    else if (empty) out.push({ text: `${c.name}: ${empty} ${empty === 1 ? "sidequest has" : "sidequests have"} no good clip`, href: `#/campaign/${c.id}`, tone: "" });
    return out;
  });

  return (
    <>
      <div className="mb-6 flex items-center justify-between gap-3">
        <h1 className="text-4xl">Control panel</h1>
        <button className="btn" onClick={() => setCreating(true)}>
          New campaign
        </button>
      </div>
      <ErrorText>{all.error}</ErrorText>
      {!all.data && !all.error && <p className="text-muted animate-pulse text-center">Loading...</p>}

      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {stats.map((s) => (
          <div key={s.label} className="card">
            <p className="font-display text-4xl font-extrabold">{s.value}</p>
            <p className="text-muted text-xs font-semibold">{s.label}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <section className="card space-y-3">
          <h2 className="text-xl">Campaigns</h2>
          {data.map(({ campaign: c, subs, cuts }) => {
            const good = c.quests.filter((_, i) => subs[i]!.some((s) => s.status === "SCORED" && s.brandSafe !== false)).length;
            return (
              <div key={c.id} className="bg-base flex flex-wrap items-center gap-4 rounded-xl p-3">
                <Poster campaign={c} className="h-14 w-14 shrink-0 rounded-lg" />
                <a href={`#/campaign/${c.id}`} className="min-w-40 flex-1">
                  <span className="font-display block truncate font-extrabold">{c.name}</span>
                  <span className="text-muted text-xs">
                    {STAGES.find((s) => s.stage === c.stage)?.label} · {subs.flat().filter((s) => s.status !== "UPLOADED").length} clips
                    {cuts[0] && ` · video ${cuts[0].status.toLowerCase()}`}
                  </span>
                </a>
                <div className="w-40">
                  <div className="bg-line flex h-2 overflow-hidden rounded-full">
                    <span className="bg-orange transition-all" style={{ width: `${c.quests.length ? (good / c.quests.length) * 100 : 0}%` }} />
                  </div>
                  <p className="text-muted mt-1 text-xs">
                    {good}/{c.quests.length} sidequests covered
                  </p>
                </div>
                <a className="btn-ghost" href={`#/studio/${c.id}`}>
                  Studio
                </a>
              </div>
            );
          })}
        </section>

        <div className="space-y-4">
          <section className="card space-y-2">
            <h2 className="text-xl">To do</h2>
            {all.data && todo.length === 0 && <p className="text-muted text-sm">Nothing waiting.</p>}
            {todo.map((t) => (
              <a key={t.text} href={t.href} className={`bg-base block rounded-xl px-3 py-2 text-sm hover:bg-white/10 ${t.tone}`}>
                {t.text}
              </a>
            ))}
          </section>
          <section className="card space-y-2">
            <h2 className="text-xl">Videos</h2>
            {all.data && videos.length === 0 && <p className="text-muted text-sm">No videos yet.</p>}
            {videos.slice(0, 4).map(({ cut, name }) => (
              <a key={cut.id} href={cut.videoUrl!} target="_blank" rel="noreferrer" className="bg-base block rounded-xl px-3 py-2 text-sm hover:bg-white/10">
                <span className="block truncate font-semibold">{name}</span>
                <span className="text-muted text-xs">
                  {when(cut.createdAt)} · {cut.status.toLowerCase()}
                </span>
              </a>
            ))}
          </section>
        </div>
      </div>
      {creating && <NewCampaign onClose={() => setCreating(false)} />}
    </>
  );
}

export function Campaigns() {
  const campaigns = usePoll(api.campaigns, "campaigns");
  const [creating, setCreating] = useState(false);
  return (
    <>
      <h1 className="mb-6 text-center text-4xl">Campaigns</h1>
      <div className="mb-8 flex justify-center">
        <button className="btn" onClick={() => setCreating(true)}>
          New campaign
        </button>
      </div>
      <ErrorText>{campaigns.error}</ErrorText>
      <div className="flex flex-wrap justify-center gap-6">
        {campaigns.data?.map((c) => (
          <div key={c.id} className="w-full max-w-72 space-y-2">
            <CampaignCard c={c} />
            <ul className="text-muted px-4 text-sm">
              {c.quests.map((q) => (
                <li key={q.id} className="truncate">
                  {q.title}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      {creating && <NewCampaign onClose={() => setCreating(false)} />}
    </>
  );
}

const LAYOUTS: Record<number, (QuestRole | null)[]> = {
  1: [null],
  2: ["hook", "content"],
  3: ["hook", "content", "cta"],
  4: ["hook", "content", "content", "cta"],
};
const EMPTY = { title: "", visible: "", said: "", avoid: "" };

function NewCampaign({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState("");
  const [cover, setCover] = useState<File>();
  const [count, setCount] = useState(3);
  const [quests, setQuests] = useState(() => [EMPTY, EMPTY, EMPTY, EMPTY]);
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
          });
        }
        await api.publish(c.id);
        location.hash = `#/campaign/${c.id}`;
        onClose();
      } catch (err) {
        // The campaign exists: finish it on its page instead of creating a second one.
        console.warn(`campaign saved as draft: ${(err as Error).message}`);
        location.hash = `#/campaign/${c.id}`;
      }
    });
  }

  return (
    <Modal title="New campaign" onClose={onClose} wide>
      <form onSubmit={submit} className="space-y-4">
        <div className="flex flex-wrap items-end gap-3">
          <label className="label flex-1">
            Name
            <input className="field" value={name} onChange={(e) => setName(e.target.value)} autoFocus required />
          </label>
          <FileButton ghost label={cover ? cover.name : "Cover"} accept="image/*" onPick={setCover} />
        </div>
        <fieldset className="border-line flex flex-wrap items-end gap-4 rounded-2xl border p-3">
          <legend className="font-display px-2 font-extrabold">Brand kit</legend>
          <BrandSource value={source} onChange={(patch) => setSource((v) => ({ ...v, ...patch }))} />
          <StylePicker
            active={brand.style}
            onPick={(s) => setLook({ style: s.name, font: s.font, primaryColor: s.primaryColor, accentColor: s.accentColor, transition: s.transition })}
          />
          <label className="label">
            Primary
            <input type="color" className="h-9 w-14" value={primaryColor.toLowerCase()} onChange={(e) => setLook({ primaryColor: e.target.value })} />
          </label>
          <label className="label">
            Accent
            <input type="color" className="h-9 w-14" value={accentColor.toLowerCase()} onChange={(e) => setLook({ accentColor: e.target.value })} />
          </label>
          <label className="label">
            Font
            <select className="field" value={font} onChange={(e) => setLook({ font: e.target.value, style: undefined })}>
              {[...new Set([...FONTS.map((f) => f.name), font])].map((f) => (
                <option key={f}>{f}</option>
              ))}
            </select>
          </label>
          <label className="label flex-1">
            Call to action
            <input className="field" value={ctaText} onChange={(e) => setLook({ ctaText: e.target.value })} />
          </label>
          {kit.data?.logoUrl && <img src={kit.data.logoUrl} alt="Logo" className="max-h-9" />}
          <FileButton
            ghost
            label={kit.data?.logoUrl ? "Change logo" : "Upload logo"}
            accept="image/png,image/jpeg,image/svg+xml,image/webp"
            disabled={busy}
            onPick={(f) => void run(async () => (await api.saveBrandKit({ logoUrl: await api.uploadFile("logo", f) }), kit.refresh()))}
          />
        </fieldset>
        <div className="label">
          Sidequests
          <div className="flex gap-2">
            {[1, 2, 3, 4].map((n) => (
              <button type="button" key={n} aria-pressed={count === n} onClick={() => setCount(n)} className={count === n ? "btn" : "btn-ghost text-ink"}>
                {n}
              </button>
            ))}
          </div>
        </div>
        {roles.map((role, i) => (
          <fieldset key={i} className="border-line grid gap-3 rounded-2xl border p-3 sm:grid-cols-2">
            <legend className="font-display px-2 font-extrabold">
              Sidequest {i + 1}
              {role && <span className="text-muted"> · {ROLE_NAME[role]}</span>}
            </legend>
            <label className="label sm:col-span-2">
              Title
              <input className="field" placeholder="Sala e plină" value={quests[i]!.title} onChange={(e) => set(i, { title: e.target.value })} required />
            </label>
            {QUEST_FIELDS.map(([key, label, example]) => (
              <label key={key} className="label">
                {label}
                <input className="field" placeholder={example} value={quests[i]![key]} onChange={(e) => set(i, { [key]: e.target.value })} />
              </label>
            ))}
          </fieldset>
        ))}
        <ErrorText>{error}</ErrorText>
        <button className="btn w-full" disabled={busy || !ready}>
          {busy ? "Launching..." : "Launch"}
        </button>
      </form>
    </Modal>
  );
}
