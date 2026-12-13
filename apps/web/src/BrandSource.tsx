import { FileButton } from "./ui";

export type BrandSourceKind = "manual" | "template";
export interface BrandSourceValue {
  brandSource: BrandSourceKind;
  website: string;
  manual?: File;
  icon?: File;
  stories?: File[];
}

const MAX_MANUAL = 10_000_000;

/** What the editor takes the style from: the brand manual, or colors and icon. */
export function BrandSource({ value, saved, disabled, onChange }: { value: BrandSourceValue; saved?: { manualUrl?: string | null; iconUrl?: string | null; references?: string[] }; disabled?: boolean; onChange: (patch: Partial<BrandSourceValue>) => void }) {
  return (
    <div className="flex w-full flex-col gap-2.5">
      <label className="flex w-fit cursor-pointer items-center gap-3 text-[15px]">
        <input type="checkbox" className="switch" disabled={disabled} checked={value.brandSource === "manual"} onChange={(e) => onChange({ brandSource: e.target.checked ? "manual" : "template" })} />
        {value.brandSource === "manual" ? "Style from the brand manual" : "Style from colors and icon"}
      </label>
      <div className="flex flex-wrap items-center gap-2">
        {value.brandSource === "manual" ? (
          <FileButton ghost disabled={disabled} accept="application/pdf" label={value.manual?.name ?? (saved?.manualUrl ? "Replace manual" : "Upload PDF")} onPick={(f) => f.size <= MAX_MANUAL && onChange({ manual: f })} />
        ) : (
          <>
            <FileButton ghost disabled={disabled} accept="image/png,image/svg+xml,image/jpeg,image/webp,image/x-icon,.ico" label={value.icon?.name ?? (saved?.iconUrl ? "Change icon" : "Upload icon")} onPick={(f) => onChange({ icon: f })} />
            <input className="field !w-auto min-w-44 flex-1" disabled={disabled} aria-label="Website with your icon" placeholder="or website" value={value.website} onChange={(e) => onChange({ website: e.target.value })} />
          </>
        )}
        <FileButton
          ghost
          disabled={disabled}
          accept="image/png,image/jpeg,image/webp"
          label={value.stories?.length ? `${value.stories.length} stories` : saved?.references?.length ? `Stories (${saved.references.length})` : "Add story screenshot"}
          onPick={(f) => onChange({ stories: [...(value.stories ?? []), f].slice(-6) })}
        />
      </div>
    </div>
  );
}
