import type { Brand, Quest } from "@truegc/contracts";
import { useState, type FormEvent } from "react";
import { api } from "./api";

export function NewQuest({ onCreated }: { onCreated: (q: Quest) => void }) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      onCreated(await api.createQuest({ title: title.trim(), description: description.trim() }));
      setTitle("");
      setDescription("");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="card space-y-2">
      <h2 className="font-semibold">New quest</h2>
      <input className="field" placeholder="Title" value={title} onChange={(e) => setTitle(e.target.value)} required />
      <textarea
        className="field"
        rows={3}
        placeholder="What should attendees film?"
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        required
      />
      <button className="btn w-full" disabled={busy || !title.trim() || !description.trim()}>
        {busy ? "Generating criteria..." : "Create quest"}
      </button>
      {error && <p className="text-sm text-red-300">{error}</p>}
    </form>
  );
}

const FONTS = ["Inter", "Arial", "Georgia"];

export function BrandForm({ quest, onSaved }: { quest: Quest; onSaved: () => void }) {
  const [brand, setBrand] = useState<Brand>(
    quest.brand ?? { primaryColor: "#111111", accentColor: "#ff3366", font: "Inter", ctaText: "Join the quest at trueGC" },
  );
  const [status, setStatus] = useState<string>();
  const set = (patch: Partial<Brand>) => {
    setBrand((b) => ({ ...b, ...patch }));
    setStatus(undefined);
  };

  async function save(e: FormEvent) {
    e.preventDefault();
    try {
      await api.saveBrand(quest.id, { ...brand, logoUrl: brand.logoUrl || undefined });
      setStatus("Saved");
      onSaved();
    } catch (err) {
      setStatus((err as Error).message);
    }
  }

  return (
    <details className="mt-4">
      <summary className="cursor-pointer text-sm font-semibold text-rose-300">Brand</summary>
      <form onSubmit={save} className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
        <label>
          Primary colour
          <input type="color" className="mt-1 block h-9 w-full" value={brand.primaryColor} onChange={(e) => set({ primaryColor: e.target.value })} />
        </label>
        <label>
          Accent colour
          <input type="color" className="mt-1 block h-9 w-full" value={brand.accentColor} onChange={(e) => set({ accentColor: e.target.value })} />
        </label>
        <label>
          Font
          <select className="field mt-1" value={brand.font} onChange={(e) => set({ font: e.target.value })}>
            {FONTS.map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
        </label>
        <label>
          Call to action
          <input className="field mt-1" value={brand.ctaText} onChange={(e) => set({ ctaText: e.target.value })} required />
        </label>
        <label className="sm:col-span-2">
          Logo URL (optional)
          <input type="url" className="field mt-1" value={brand.logoUrl ?? ""} onChange={(e) => set({ logoUrl: e.target.value })} />
        </label>
        <div className="flex items-center gap-3">
          <button className="btn">Save brand</button>
          {status && <span className="text-neutral-400">{status}</span>}
        </div>
      </form>
    </details>
  );
}
