import type { BrandAsset, BrandKit, UpdateBrandKitBody } from "@truegc/contracts";
import { useEffect, useState } from "react";
import { FONTS, fontUrl, loadFonts } from "./looks";
import { api, usePoll } from "./api";
import { ErrorText, FileButton, Loader, useAction } from "./ui";

export function BrandAssets() {
  const kit = usePoll(api.brandKit, "brand-kit", 30_000);
  if (!kit.data && !kit.error) return <Loader />;
  return (
    <>
      <h1 className="title">Brand Assets</h1>
      <ErrorText>{kit.error}</ErrorText>
      {kit.data && <Sheet kit={kit.data} onChange={kit.refresh} />}
    </>
  );
}

function Sheet({ kit, onChange }: { kit: BrandKit; onChange: () => void }) {
  const [colors, setColors] = useState({ primaryColor: kit.primaryColor, accentColor: kit.accentColor, palette: kit.palette });
  const { busy, error, run } = useAction();
  useEffect(loadFonts, []);
  const save = (patch: UpdateBrandKitBody) =>
    run(async () => {
      await api.saveBrandKit(patch);
      onChange();
    });
  const dirty = JSON.stringify(colors) !== JSON.stringify({ primaryColor: kit.primaryColor, accentColor: kit.accentColor, palette: kit.palette });
  const swatch = (value: string, set: (v: string) => void, label: string) => (
    <input type="color" aria-label={label} className="h-12 w-12 cursor-pointer rounded-lg" value={value} onChange={(e) => set(e.target.value)} />
  );

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <section className="card flex flex-col items-start gap-4">
        <h2 className="eyebrow">Logo</h2>
        {kit.logoUrl && <img src={kit.logoUrl} alt="Logo" className="max-h-32" />}
        <FileButton
          ghost
          label="Upload logo"
          accept="image/png,image/jpeg,image/svg+xml,image/webp"
          disabled={busy}
          onPick={(f) =>
            void run(async () => {
              await api.saveBrandKit({ logoUrl: await api.uploadFile("logo", f) });
              onChange();
            })
          }
        />
      </section>

      <section className="card flex flex-col items-start gap-4">
        <h2 className="eyebrow">Colours</h2>
        <div className="flex flex-wrap items-center gap-2">
          {swatch(colors.primaryColor, (v) => setColors((c) => ({ ...c, primaryColor: v })), "Primary")}
          {swatch(colors.accentColor, (v) => setColors((c) => ({ ...c, accentColor: v })), "Accent")}
          {colors.palette.map((p, i) => (
            <span key={i}>{swatch(p, (v) => setColors((c) => ({ ...c, palette: c.palette.map((x, j) => (j === i ? v : x)) })), `Colour ${i + 3}`)}</span>
          ))}
          {colors.palette.length < 4 && (
            <button className="border-line text-muted h-12 w-12 rounded-lg border border-dashed text-xl" aria-label="Add colour" onClick={() => setColors((c) => ({ ...c, palette: [...c.palette, "#f4efe6"] }))}>
              +
            </button>
          )}
        </div>
        <button className="btn" disabled={busy || !dirty} onClick={() => void save(colors)}>
          Save
        </button>
      </section>

      <section className="card flex flex-col items-start gap-4">
        <h2 className="eyebrow">Font</h2>
        <p className="text-4xl font-extrabold" style={{ fontFamily: `"${kit.font}", sans-serif` }}>
          Join the quest
        </p>
        <select
          className="field"
          value={kit.font}
          disabled={busy}
          // An uploaded font keeps its own file.
          onChange={(e) => void save({ font: e.target.value, fontUrl: fontUrl(e.target.value) })}
        >
          {[...new Set([...FONTS.map((f) => f.name), kit.font])].map((f) => (
            <option key={f}>{f}</option>
          ))}
        </select>
        <FileButton
          ghost
          label="Upload font"
          accept=".ttf,.otf,.woff2"
          disabled={busy}
          onPick={(f) =>
            void run(async () => {
              const url = await api.uploadFile("font", f);
              await api.saveBrandKit({ font: f.name.replace(/\.\w+$/, ""), fontUrl: url });
              onChange();
            })
          }
        />
      </section>

      <Library kit={kit} kind="song" title="Songs" onChange={onChange} />
      <Library kit={kit} kind="sound" title="Sound effects" onChange={onChange} />
      <div className="md:col-span-2">
        <ErrorText>{error}</ErrorText>
      </div>
    </div>
  );
}

function Library({ kit, kind, title, onChange }: { kit: BrandKit; kind: BrandAsset["kind"]; title: string; onChange: () => void }) {
  const { busy, error, run } = useAction();
  return (
    <section className="card flex flex-col items-start gap-3">
      <h2 className="eyebrow">{title}</h2>
      {kit.assets
        .filter((a) => a.kind === kind)
        .map((a) => (
          <div key={a.id} className="bg-base w-full space-y-2 rounded-xl p-3">
            <div className="flex justify-between gap-3 text-sm">
              <span className="truncate">{a.name}</span>
              <button className="text-muted hover:text-bad" disabled={busy} onClick={() => void run(async () => (await api.deleteAsset(a.id), onChange()))}>
                Remove
              </button>
            </div>
            <audio src={a.url} controls preload="none" className="h-9 w-full" />
          </div>
        ))}
      <ErrorText>{error}</ErrorText>
      <FileButton
        ghost
        label={busy ? "Uploading..." : "Upload"}
        accept="audio/*"
        disabled={busy}
        onPick={(f) =>
          void run(async () => {
            const url = await api.uploadFile(kind, f);
            await api.addAsset({ kind, name: f.name.replace(/\.\w+$/, ""), url });
            onChange();
          })
        }
      />
    </section>
  );
}
