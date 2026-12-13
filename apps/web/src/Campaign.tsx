import type { BrandKit, Campaign, Quest, QuestRole, Submission, TransitionKind, VideoSettings } from "@truegc/contracts";
import { useState, type FormEvent } from "react";
import { api, usePoll } from "./api";
import { ambientOf } from "./data";
import { ErrorText, FileButton, Loader, Modal, useAction, useAmbient } from "./ui";

export const ROLE_NAME: Record<QuestRole, string> = { hook: "Hook", content: "Content", cta: "CTA" };

type Editing = { quest?: Quest; role: QuestRole | null };

export function CampaignPage({ id }: { id: string }) {
  const campaign = usePoll(() => api.campaign(id), `campaign:${id}`);
  const [editing, setEditing] = useState<Editing>();
  const [publishing, setPublishing] = useState(false);
  const c = campaign.data;
  useAmbient(c ? ambientOf(c) : null);
  if (!c) return campaign.error ? <ErrorText>{campaign.error}</ErrorText> : <Loader />;

  const drafts = c.quests.filter((q) => q.status === "DRAFT");
  const slot = (role: QuestRole | null, quest?: Quest) =>
    quest ? (
      <QuestCard key={quest.id} quest={quest} onEdit={() => setEditing({ quest, role })} />
    ) : (
      <button
        key={`new-${role}`}
        onClick={() => setEditing({ role })}
        className="border-line text-muted hover:text-ink hover:border-ink grid min-h-40 place-items-center rounded-2xl border border-dashed font-semibold"
      >
        + {role ? ROLE_NAME[role] : "Quest"}
      </button>
    );

  return (
    <>
      <h1 className="title !mb-2">{c.name}</h1>
      <p className="text-muted mt-1 mb-6 text-sm">
        {c.type === "single" ? "Single video" : "Multi-cut"} · {c.stage[0] + c.stage.slice(1).toLowerCase()}
      </p>
      <div className="mb-8 flex justify-center gap-3">
        {drafts.length > 0 && (
          <button className="btn" onClick={() => setPublishing(true)}>
            Publish
          </button>
        )}
        {c.stage !== "DRAFT" && (
          <a className="btn" href={`#/campaign/${c.id}/review`}>
            Review
          </a>
        )}
      </div>
      <ErrorText>{campaign.error}</ErrorText>

      <div className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {c.type === "single" ? (
          slot(null, c.quests[0])
        ) : (
          <>
            {slot("hook", c.quests.find((q) => q.role === "hook"))}
            {c.quests.filter((q) => q.role === "content").map((q) => slot("content", q))}
            {/* six sidequests at most: hook, four content, cta */}
            {c.quests.filter((q) => q.role === "content").length < 4 && slot("content")}
            {slot("cta", c.quests.find((q) => q.role === "cta"))}
          </>
        )}
      </div>

      <FinalVideo campaign={c} onSaved={campaign.refresh} />

      {editing && (
        <QuestEditor
          campaign={c}
          {...editing}
          onClose={() => setEditing(undefined)}
          onSaved={() => {
            setEditing(undefined);
            campaign.refresh();
          }}
        />
      )}
      {publishing && (
        <Publish
          campaign={c}
          drafts={drafts}
          onClose={() => setPublishing(false)}
          onDone={() => {
            setPublishing(false);
            campaign.refresh();
          }}
        />
      )}
    </>
  );
}

function QuestCard({ quest, onEdit }: { quest: Quest; onEdit: () => void }) {
  const draft = quest.status === "DRAFT";
  const subs = usePoll(() => api.submissions(quest.id), `subs:${quest.id}`);
  const people = usePoll(api.attendees, "attendees", 60_000);
  const { busy, error, run } = useAction();
  const all: Submission[] = subs.data ?? [];
  const count = (s: Submission["status"]) => all.filter((x) => x.status === s).length;
  const checking = count("PROCESSING");

  return (
    <article className="card flex min-h-40 flex-col gap-3">
      <div>
        <p className="text-muted text-xs font-semibold">
          {quest.role ? ROLE_NAME[quest.role] : "Quest"}
          {draft && " · Draft"}
        </p>
        <h3 className="text-xl">{quest.title}</h3>
      </div>
      {!draft && (
        <p className="text-sm">
          {count("SCORED")} scored · {count("REJECTED")} rejected
          {checking > 0 && <span className="text-amber animate-pulse"> · {checking} checking</span>}
        </p>
      )}
      <ErrorText>{error}</ErrorText>
      <div className="mt-auto flex gap-2">
        <button className="btn-ghost" onClick={onEdit}>
          {draft ? "Edit" : "Details"}
        </button>
        {!draft && (
          // Stands in for the phone app until it exists.
          <FileButton
            ghost
            label={busy ? "Uploading..." : "Upload clip"}
            accept="video/mp4,video/quicktime"
            disabled={busy || !people.data?.[0]}
            onPick={(f) =>
              void run(async () => {
                await api.uploadClip(quest.id, people.data![0]!.id, f);
                subs.refresh();
              })
            }
          />
        )}
      </div>
    </article>
  );
}

// The phone app shows these as typed and is in Romanian, hence the examples.
export const QUEST_FIELDS = [
  ["visible", "What to film and where", "sala plină, filmată de aproape"],
  ["said", "Must be said", "Hai la Hackstage!"],
  ["avoid", "Avoid", "băuturi alcoolice"],
] as const;

function QuestEditor({ campaign, quest, role, onClose, onSaved }: Editing & { campaign: Campaign; onClose: () => void; onSaved: () => void }) {
  const locked = !!quest && quest.status !== "DRAFT";
  const [form, setForm] = useState({
    title: quest?.title ?? "",
    visible: quest?.visible ?? "",
    said: quest?.said ?? "",
    avoid: quest?.avoid ?? "",
    referenceVideoUrl: quest?.referenceVideoUrl ?? "",
  });
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));
  const { busy, error, run } = useAction();

  function submit(e: FormEvent) {
    e.preventDefault();
    const body = {
      title: form.title.trim(),
      visible: form.visible.trim() || null,
      said: form.said.trim() || null,
      avoid: form.avoid.trim() || null,
      referenceVideoUrl: form.referenceVideoUrl || null,
    };
    void run(async () => {
      if (quest) await api.updateQuest(quest.id, body);
      else await api.addQuest(campaign.id, { ...body, role });
      onSaved();
    });
  }

  return (
    <Modal title={role ? `${ROLE_NAME[role]} quest` : "Quest"} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <fieldset disabled={locked} className="space-y-3">
          <label className="label">
            Title
            <input className="field" placeholder="Sala e plină" value={form.title} onChange={(e) => set({ title: e.target.value })} required />
          </label>
          {QUEST_FIELDS.map(([key, label, example]) => (
            <label key={key} className="label">
              {label}
              <input className="field" placeholder={example} value={form[key]} onChange={(e) => set({ [key]: e.target.value })} />
            </label>
          ))}
        </fieldset>
        {form.referenceVideoUrl && <video src={form.referenceVideoUrl} controls className="max-h-48 w-full rounded-xl bg-black" />}
        <ErrorText>{error}</ErrorText>
        {!locked && (
          <div className="flex flex-wrap gap-2">
            <FileButton
              ghost
              label="Reference video"
              accept="video/*"
              disabled={busy}
              onPick={(f) => void run(async () => set({ referenceVideoUrl: await api.uploadFile("reference", f) }))}
            />
            {quest && (
              <button
                type="button"
                className="btn-ghost text-bad"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    await api.deleteQuest(quest.id);
                    onSaved();
                  })
                }
              >
                Delete
              </button>
            )}
            <button className="btn ml-auto" disabled={busy || !form.title.trim()}>
              Save
            </button>
          </div>
        )}
      </form>
    </Modal>
  );
}

function Publish({ campaign, drafts, onClose, onDone }: { campaign: Campaign; drafts: Quest[]; onClose: () => void; onDone: () => void }) {
  const { busy, error, run } = useAction();
  return (
    <Modal title="Publish" onClose={onClose}>
      <ul className="space-y-1">
        {drafts.map((q) => (
          <li key={q.id} className="bg-base rounded-xl px-3 py-2 text-sm">
            <span className="text-muted mr-2">{q.role ? ROLE_NAME[q.role] : "Quest"}</span>
            {q.title}
          </li>
        ))}
      </ul>
      <ErrorText>{error}</ErrorText>
      <button
        className="btn w-full"
        disabled={busy}
        onClick={() =>
          void run(async () => {
            await api.publish(campaign.id);
            onDone();
          })
        }
      >
        Publish
      </button>
    </Modal>
  );
}

const SWITCHES = [
  ["music", "Music"],
  ["logoOverlay", "Logo overlay"],
  ["captions", "Captions"],
  ["endCard", "End card"],
  ["clipAudio", "Clip audio"],
] as const;

const TRANSITIONS: TransitionKind[] = ["cut", "fade", "slide", "zoom"];

function FinalVideo({ campaign, onSaved }: { campaign: Campaign; onSaved: () => void }) {
  const kit = usePoll(api.brandKit, "brand-kit", 30_000);
  const [s, setS] = useState<VideoSettings>(campaign.settings);
  const [saved, setSaved] = useState(true);
  const set = (patch: Partial<VideoSettings>) => {
    setS((v) => ({ ...v, ...patch }));
    setSaved(false);
  };
  const { busy, error, run } = useAction();
  const assets = (kind: "song" | "sound", k?: BrandKit) => k?.assets.filter((a) => a.kind === kind) ?? [];

  function save(e: FormEvent) {
    e.preventDefault();
    void run(async () => {
      await api.updateCampaign(campaign.id, { settings: s });
      setSaved(true);
      onSaved();
    });
  }

  return (
    <form onSubmit={save} className="card space-y-4">
      <h2 className="text-center text-2xl">Final video</h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <label className="label">
          Song
          <select className="field" value={s.songAssetId ?? ""} onChange={(e) => set({ songAssetId: e.target.value || null })}>
            <option value="">None</option>
            {assets("song", kit.data).map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
        <label className="label">
          Music volume
          <input type="range" min={0} max={1} step={0.05} value={s.musicVolume} onChange={(e) => set({ musicVolume: Number(e.target.value) })} className="accent-ink h-9" />
        </label>
        <label className="label">
          Call to action
          <input className="field" value={s.ctaText} onChange={(e) => set({ ctaText: e.target.value })} />
        </label>
        <label className="label">
          Transition
          <select className="field" value={s.transition} onChange={(e) => set({ transition: e.target.value as TransitionKind })}>
            {TRANSITIONS.map((t) => (
              <option key={t} value={t}>
                {t[0]!.toUpperCase() + t.slice(1)}
              </option>
            ))}
          </select>
        </label>
        <label className="label">
          Transition sound
          <select className="field" value={s.transitionSoundAssetId ?? ""} onChange={(e) => set({ transitionSoundAssetId: e.target.value || null })}>
            <option value="">None</option>
            {assets("sound", kit.data).map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
        <div className="flex gap-4">
          <label className="label">
            Primary
            <input type="color" className="h-9 w-16" value={s.primaryColor} onChange={(e) => set({ primaryColor: e.target.value })} />
          </label>
          <label className="label">
            Accent
            <input type="color" className="h-9 w-16" value={s.accentColor} onChange={(e) => set({ accentColor: e.target.value })} />
          </label>
        </div>
      </div>
      <div className="flex flex-wrap justify-center gap-5 text-sm">
        {SWITCHES.map(([key, label]) => (
          <label key={key} className="flex items-center gap-2">
            <input type="checkbox" className="switch" checked={s[key]} onChange={(e) => set({ [key]: e.target.checked })} />
            {label}
          </label>
        ))}
      </div>
      <ErrorText>{error}</ErrorText>
      <div className="flex justify-center">
        <button className="btn" disabled={busy || saved}>
          {saved ? "Saved" : "Save"}
        </button>
      </div>
    </form>
  );
}
