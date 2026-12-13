import { FileButton } from "./ui";

export type BrandSourceKind = "manual" | "template";
export interface BrandSourceValue {
  brandSource: BrandSourceKind;
  website: string;
  manual?: File;
  icon?: File;
}

const MAX_MANUAL = 10_000_000;

/** What the editor takes the style from: the brand manual, or colors and icon. */
export function BrandSource({ value, saved, disabled, onChange }: { value: BrandSourceValue; saved?: { manualUrl?: string | null; iconUrl?: string | null }; disabled?: boolean; onChange: (patch: Partial<BrandSourceValue>) => void }) {
  return (
    <div className="flex w-full flex-wrap items-center gap-2">
      {(["manual", "template"] as const).map((kind) => (
        <button type="button" key={kind} disabled={disabled} aria-pressed={value.brandSource === kind} className={value.brandSource === kind ? "btn" : "btn-ghost text-ink"} onClick={() => onChange({ brandSource: kind })}>
          {kind === "manual" ? "Brand manual" : "Colors and icon"}
        </button>
      ))}
      {value.brandSource === "manual" ? (
        <FileButton ghost disabled={disabled} accept="application/pdf" label={value.manual?.name ?? (saved?.manualUrl ? "Replace manual" : "Upload PDF")} onPick={(f) => f.size <= MAX_MANUAL && onChange({ manual: f })} />
      ) : (
        <>
          <FileButton ghost disabled={disabled} accept="image/png,image/svg+xml,image/jpeg,image/webp,image/x-icon,.ico" label={value.icon?.name ?? (saved?.iconUrl ? "Change icon" : "Upload icon")} onPick={(f) => onChange({ icon: f })} />
          <input className="field min-w-0 flex-1" disabled={disabled} aria-label="Website with your icon" placeholder="or website" value={value.website} onChange={(e) => onChange({ website: e.target.value })} />
        </>
      )}
    </div>
  );
}
