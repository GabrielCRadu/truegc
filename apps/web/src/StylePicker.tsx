import { useEffect } from "react";
import { loadFonts, STYLES, type Style } from "./looks";

/** A row of style tiles, each drawn like the end card it produces. */
export function StylePicker({ active, onPick }: { active?: string; onPick: (s: Style) => void }) {
  useEffect(loadFonts, []);
  return (
    <div className="flex w-full min-w-0 gap-2 overflow-x-auto pb-1">
      {STYLES.map((s) => (
        <button type="button" key={s.name} aria-pressed={active === s.name} onClick={() => onPick(s)} className="flex shrink-0 flex-col items-center gap-1.5">
          <span className={`grid h-24 w-16 place-items-center rounded-xl border-2 ${active === s.name ? "border-ink" : "border-line"}`} style={{ background: s.primaryColor }}>
            <span className="rounded-full px-2 py-0.5 text-sm font-extrabold" style={{ background: s.accentColor, color: s.primaryColor, fontFamily: `"${s.font}", sans-serif` }}>
              Aa
            </span>
          </span>
          <span className={`text-xs font-semibold ${active === s.name ? "text-ink" : "text-muted"}`}>{s.name}</span>
        </button>
      ))}
    </div>
  );
}
