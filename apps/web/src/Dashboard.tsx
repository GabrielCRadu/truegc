import type { Campaign, CampaignStage, CampaignType } from "@truegc/contracts";
import { useState, type FormEvent } from "react";
import { api, usePoll } from "./api";
import { ErrorText, FileButton, Modal, Poster, useAction } from "./ui";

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

export function Dashboard() {
  const campaigns = usePoll(api.campaigns, "campaigns");
  return (
    <>
      <h1 className="mb-8 text-center text-4xl">Dashboard</h1>
      <ErrorText>{campaigns.error}</ErrorText>
      <div className="grid gap-6 md:grid-cols-3">
        {STAGES.map(({ stage, label }) => {
          const list = campaigns.data?.filter((c) => c.stage === stage) ?? [];
          return (
            <section key={stage} className="space-y-4">
              <h2 className="text-center text-lg">
                {label} <span className="text-muted">{list.length}</span>
              </h2>
              {list.map((c) => (
                <CampaignCard key={c.id} c={c} />
              ))}
            </section>
          );
        })}
      </div>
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

function NewCampaign({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState("");
  const [type, setType] = useState<CampaignType>("multi");
  const [cover, setCover] = useState<File>();
  const { busy, error, run } = useAction();

  function submit(e: FormEvent) {
    e.preventDefault();
    void run(async () => {
      const coverUrl = cover ? await api.uploadFile("cover", cover) : null;
      const c = await api.createCampaign({ name: name.trim(), type, coverUrl });
      location.hash = `#/campaign/${c.id}`;
    });
  }

  return (
    <Modal title="New campaign" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <label className="label">
          Name
          <input className="field" value={name} onChange={(e) => setName(e.target.value)} autoFocus required />
        </label>
        <div className="grid grid-cols-2 gap-3">
          {(["single", "multi"] as const).map((t) => (
            <button
              type="button"
              key={t}
              aria-pressed={type === t}
              onClick={() => setType(t)}
              className={`rounded-xl border p-4 font-semibold ${type === t ? "border-ink bg-white/10" : "border-line text-muted"}`}
            >
              {typeName(t)}
            </button>
          ))}
        </div>
        <FileButton ghost label={cover ? cover.name : "Cover"} accept="image/*" onPick={setCover} />
        <ErrorText>{error}</ErrorText>
        <button className="btn w-full" disabled={busy || !name.trim()}>
          Create
        </button>
      </form>
    </Modal>
  );
}
