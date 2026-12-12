import type { Campaign } from "@truegc/contracts";
import { useState, type ReactNode } from "react";

/** Run an async action with a busy flag and an error message. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(undefined);
    try {
      await fn();
      return true;
    } catch (err) {
      setError((err as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, run };
}

export function ErrorText({ children }: { children?: string }) {
  return children ? <p className="text-bad text-sm">{children}</p> : null;
}

export function Modal({ title, onClose, wide, children }: { title: string; onClose: () => void; wide?: boolean; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-20 grid place-items-center overflow-y-auto bg-black/75 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-label={title}
        className={`card border-line my-auto w-full space-y-4 border ${wide ? "max-w-3xl" : "max-w-md"}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-2xl">{title}</h2>
          <button className="text-muted hover:text-ink text-2xl leading-none" onClick={onClose} aria-label="Close">
            &times;
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function FileButton({ label, accept, disabled, onPick, ghost }: { label: string; accept: string; disabled?: boolean; ghost?: boolean; onPick: (f: File) => void }) {
  return (
    <label className={`${ghost ? "btn-ghost" : "btn"} text-center ${disabled ? "pointer-events-none opacity-35" : ""}`}>
      {label}
      <input
        type="file"
        accept={accept}
        disabled={disabled}
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) onPick(f);
        }}
      />
    </label>
  );
}

/** Flat poster: the cover image, or geometric shapes picked from the id. */
export function Poster({ campaign, className = "" }: { campaign: Pick<Campaign, "id" | "coverUrl">; className?: string }) {
  if (campaign.coverUrl) return <img src={campaign.coverUrl} alt="" className={`object-cover ${className}`} />;
  const n = [...campaign.id].reduce((s, c) => s + c.charCodeAt(0), 0);
  const bg = ["var(--poster-1)", "var(--poster-2)", "var(--poster-3)"];
  const shapes = [
    <circle key="s" cx="70" cy="62" r="42" fill={bg[(n + 1) % 3]} />,
    <path key="s" d="M0 100 L60 10 L120 100 Z" fill={bg[(n + 1) % 3]} />,
    <path key="s" d="M0 100 A60 60 0 0 1 120 100 Z" fill={bg[(n + 1) % 3]} />,
  ];
  return (
    <svg viewBox="0 0 160 100" preserveAspectRatio="xMidYMid slice" className={className} style={{ background: bg[n % 3] }} aria-hidden>
      {shapes[(n >> 2) % 3]}
      <rect x="116" y="12" width="30" height="30" fill={bg[(n + 2) % 3]} />
    </svg>
  );
}

const ICONS = {
  dashboard: <path d="M4 4h7v7H4zM13 4h7v4h-7zM13 11h7v9h-7zM4 13h7v7H4z" />,
  campaigns: <path d="M4 5h16v14H4zM10 9l5 3-5 3z" />,
  studio: <path d="M4 9h16v11H4zM4 9l-1-4 16-3 1 4zM8 4l3 4M13 3l3 4" />,
  brand: <path d="M12 3a9 9 0 1 0 0 18c1.500 0 1.500-1.200 1-2s0-2 1.500-2H17a4 4 0 0 0 4-4c0-5.500-4-10-9-10zM7.500 11.500h.010M11 7.500h.010M15.500 8h.010" />,
  gear: <path d="M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 2v3M12 19v3M2 12h3M19 12h3M4.900 4.900 7 7M17 17l2.100 2.100M4.900 19.100 7 17M17 7l2.100-2.100" />,
};

export function Icon({ name }: { name: keyof typeof ICONS }) {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {ICONS[name]}
    </svg>
  );
}

/** Real counts only; `active` adds the moving stripe while work is running. */
export function Progress({ label, done, total, active, note }: { label: string; done: number; total: number; active?: boolean; note?: string }) {
  const pct = total ? Math.round((done / total) * 100) : 0;
  return (
    <div>
      <div className="mb-1.5 flex justify-between gap-2 text-xs font-semibold">
        <span>{label}</span>
        <span className="text-muted tabular-nums">{note ?? `${done}/${total}`}</span>
      </div>
      <div className="bg-base relative h-2 overflow-hidden rounded-full" role="progressbar" aria-label={label} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <div className="bg-ink h-full rounded-full transition-[width] duration-500" style={{ width: `${pct}%` }} />
        {active && <div className="progress-run bg-muted absolute inset-y-0 w-1/3 rounded-full" />}
      </div>
    </div>
  );
}
