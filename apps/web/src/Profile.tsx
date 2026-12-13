import type { BrandKit } from "@truegc/contracts";
import { useState } from "react";
import { api, usePoll } from "./api";
import { Sheet } from "./Brand";
import { ErrorText, FileButton, Loader, PageHead, Segmented, useAction } from "./ui";

const KEY = "truegc.contact";
const FIELDS = [
  ["name", "Name", "Demo organiser"],
  ["email", "Email", "name@company.com"],
  ["phone", "Phone", "+40 700 000 000"],
  ["company", "Company", "Hackstage"],
  ["website", "Website", "https://hackstage.ai"],
] as const;
type Contact = Record<(typeof FIELDS)[number][0], string>;

function readContact(): Contact {
  try {
    return { name: "", email: "", phone: "", company: "", website: "", ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
  } catch {
    return { name: "", email: "", phone: "", company: "", website: "" };
  }
}

/** The organiser's account: who they are and what their brand is. */
export function Profile() {
  const kit = usePoll(api.brandKit, "brand-kit", 30_000);
  const [contact, setContact] = useState(readContact);
  const [saved, setSaved] = useState(true);
  const [mode, setMode] = useState<"manual" | "pieces">("manual");
  if (!kit.data && !kit.error) return <Loader />;

  return (
    <>
      <PageHead title={contact.name || "Demo organiser"} meta="Organiser account" />
      <div className="space-y-4">
        <form
          className="card"
          onSubmit={(e) => {
            e.preventDefault();
            localStorage.setItem(KEY, JSON.stringify(contact));
            setSaved(true);
          }}
        >
          <h2 className="eyebrow mb-4">Contact</h2>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {FIELDS.map(([key, label, example]) => (
              <label key={key} className="label">
                {label}
                <input
                  className="field"
                  type={key === "email" ? "email" : "text"}
                  placeholder={example}
                  value={contact[key]}
                  onChange={(e) => (setContact((c) => ({ ...c, [key]: e.target.value })), setSaved(false))}
                />
              </label>
            ))}
          </div>
          <div className="mt-4 flex items-center justify-between gap-4">
            <span className="text-muted text-xs">Kept on this device for now.</span>
            <button className="btn" disabled={saved}>
              {saved ? "Saved" : "Save"}
            </button>
          </div>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-4">
          <h2 className="eyebrow">Brand</h2>
          <Segmented label="How to add the brand" value={mode} onChange={setMode} options={[{ value: "manual", label: "Brand manual" }, { value: "pieces", label: "One by one" }]} />
        </div>
        <ErrorText>{kit.error}</ErrorText>
        {kit.data && (mode === "manual" ? <Manual kit={kit.data} onChange={kit.refresh} /> : <Sheet kit={kit.data} onChange={kit.refresh} />)}
      </div>
    </>
  );
}

/** One PDF with the whole brand; the editor reads it. */
function Manual({ kit, onChange }: { kit: BrandKit; onChange: () => void }) {
  const { busy, error, run } = useAction();
  const manuals = kit.assets.filter((a) => a.kind === "reference");
  return (
    <section className="card max-w-2xl space-y-3">
      <h2 className="eyebrow">Brand manual</h2>
      <p className="text-muted text-sm">Upload the PDF once. Logo, colours, fonts and tone are read from it when a video is edited.</p>
      {manuals.length > 0 && (
        <ul>
          {manuals.map((m) => (
            <li key={m.id} className="row !font-normal">
              <a href={m.url} target="_blank" rel="noreferrer" className="truncate hover:underline">
                {m.name}
              </a>
              <button className="text-muted hover:text-bad text-sm" disabled={busy} onClick={() => void run(async () => (await api.deleteAsset(m.id), onChange()))}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      <ErrorText>{error}</ErrorText>
      <FileButton
        ghost
        disabled={busy}
        accept="application/pdf"
        label={busy ? "Uploading..." : manuals.length ? "Add another PDF" : "Upload PDF"}
        onPick={(f) =>
          void run(async () => {
            const url = await api.uploadFile("reference", f);
            await api.addAsset({ kind: "reference", name: f.name.replace(/\.pdf$/i, ""), url });
            onChange();
          })
        }
      />
    </section>
  );
}
