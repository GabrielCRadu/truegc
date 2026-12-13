import type { Campaign } from "@truegc/contracts";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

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
    <div className="fixed inset-0 z-40 grid place-items-center overflow-y-auto bg-black/60 p-4 backdrop-blur-md" onClick={onClose}>
      <div
        role="dialog"
        aria-label={title}
        className={`card my-auto w-full space-y-4 !p-7 ${wide ? "max-w-3xl" : "max-w-md"}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[28px]">{title}</h2>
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

/** The cover image, or a navy wash whose light falls differently per campaign. */
export function Poster({ campaign, className = "" }: { campaign: Pick<Campaign, "id" | "coverUrl">; className?: string }) {
  if (campaign.coverUrl) return <img src={campaign.coverUrl} alt="" className={`object-cover ${className}`} />;
  const n = [...campaign.id].reduce((s, c) => s + c.charCodeAt(0), 0);
  const light = ["#2e3a66", "#3a4670", "#232f5c"][n % 3];
  return <span aria-hidden className={`block ${className}`} style={{ background: `radial-gradient(120% 80% at ${20 + (n % 7) * 10}% 20%, ${light}, #0d1228 75%)` }} />;
}

const ICONS = {
  arrow: <path d="M7 17L17 7M9 7h8v8" />,
  chevron: <path d="M9 6l6 6-6 6" />,
  back: <path d="M15 5l-7 7 7 7" />,
  check: <path d="M5 12.5l4.500 4.500L19 7.500" />,
  cross: <path d="M7 7l10 10M17 7L7 17" />,
  play: <path d="M8 5.500v13l10.500-6.500z" />,
  upload: <path d="M12 16V5M7 10l5-5 5 5M5 19h14" />,
  plus: <path d="M12 5v14M5 12h14" />,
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
      <div className="mb-2 flex justify-between gap-2 text-xs font-medium">
        <span>{label}</span>
        <span className="text-muted tabular-nums">{note ?? `${done}/${total}`}</span>
      </div>
      <Bar pct={pct} label={label} active={active} />
    </div>
  );
}

export function Bar({ pct, label, active }: { pct: number; label: string; active?: boolean }) {
  return (
    <div className="relative h-[3px] overflow-hidden rounded-full bg-white/12" role="progressbar" aria-label={label} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <div className="bg-ink h-full rounded-full transition-[width] duration-500" style={{ width: `${pct}%` }} />
      {active && <div className="progress-run bg-muted absolute inset-y-0 w-1/3 rounded-full" />}
    </div>
  );
}

/** A large figure with its unit beside it. */
export function Figure({ value, unit, size = 56 }: { value: string | number; unit?: string; size?: number }) {
  return (
    <p className="flex items-start gap-2">
      <span className="num" style={{ fontSize: size }}>
        {value}
      </span>
      {unit && <span className="text-muted">{unit}</span>}
    </p>
  );
}

const MARK =
  "M91 71L134.5 28C138 25 146 25.5 151.5 28.5L202.5 79.5L202 82.5L171 83.5L141.75 58.5L103 79.5C97.5 79 92 75 91 71ZM69.5 91.25L127 119L54 138.75C45 135 37 126 36.75 117C36.75 112 38.5 109.5 42 106L53.5 95C58 91 63.5 90.5 69.5 91.25ZM155 105.5L222 113.25C230 117 233 122 233 128.5C233 132 232.25 134.5 231.5 137L184 184.25L167.5 150.5L192 133L154.5 106.5ZM72.75 159.5L96.5 149.75L133.5 183.5L151.5 163.5 154.5 161.5 155.25 165L159 183.5C159.5 192 157 196 154 200L143 210.5C140 213.5 137 214.25 133.5 214.25C130 214.25 127 213.5 125.5 212.5Z";
const WORD = [
  "M108 135H372V168H108Z",
  "M223 167H256V432H223Z",
  "M423 432V276.5A106.5 106.5 0 0 1 597.24 194.32L576.25 219.79A73.5 73.5 0 0 0 456 276.5V432Z",
  "M683 135H716V323A79.5 79.5 0 0 0 875 323V135H908V323A112.5 112.5 0 0 1 683 323Z",
  "M1222.70 371.95A131.0 131.0 0 1 1 1242.00 303.50L1209.00 303.50A98.0 98.0 0 1 0 1194.56 354.70Z",
  "M996 287H1241.5V320H996Z",
  "M1580.94 170.06A158.3 158.3 0 1 0 1597.87 373.93L1600 367V275Q1600 265 1590 265H1468V298H1567V360A125.3 125.3 0 1 1 1557.60 193.40Z",
  "M1963.76 368.22A158.3 158.3 0 1 1 1963.76 195.78L1936.09 213.76A125.3 125.3 0 1 0 1936.09 350.24Z",
];

/** A few mutually exclusive choices as one joined control. */
export function Segmented<T extends string>({ value, options, onChange, label, disabled }: { value: T; options: { value: T; label: ReactNode; disabled?: boolean }[]; onChange: (v: T) => void; label: string; disabled?: boolean }) {
  return (
    <div role="group" aria-label={label} className="border-line flex w-fit max-w-full gap-0.5 overflow-x-auto rounded-lg border p-0.5">
      {options.map((o) => (
        <button type="button" key={o.value} aria-pressed={o.value === value} disabled={disabled || o.disabled} onClick={() => onChange(o.value)} className={`rounded-md px-3 py-1.5 text-[13px] font-medium whitespace-nowrap tabular-nums disabled:opacity-35 ${o.value === value ? "bg-ink text-navy" : "text-muted hover:text-ink"}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** A yes or no setting: label on the left, switch on the right. */
export function SwitchRow({ label, checked, onChange, disabled }: { label: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className="row cursor-pointer !font-normal">
      {label}
      <input type="checkbox" className="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

/** Title on the left, what you can do on the right, small line of facts below. */
export function PageHead({ title, meta, children }: { title: ReactNode; meta?: ReactNode; children?: ReactNode }) {
  return (
    <header className="mb-7 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        <h1 className="title !mb-0">{title}</h1>
        {meta && <p className="text-muted mt-2 text-sm">{meta}</p>}
      </div>
      {children && <div className="flex items-center gap-2 pb-1.5">{children}</div>}
    </header>
  );
}

/** The page behind the content borrows its light from the campaign's own picture. */
export const AmbientContext = createContext<(url: string | null) => void>(() => {});

export function useAmbient(url?: string | null) {
  const set = useContext(AmbientContext);
  useEffect(() => {
    set(url ?? null);
    return () => set(null);
  }, [set, url]);
}

export function Ambient({ url }: { url: string | null }) {
  // The footage gives the shape of the light; the only colour is the brand blue.
  return (
    <div aria-hidden className="pointer-events-none fixed inset-x-0 top-0 -z-10 h-[75vh] overflow-hidden transition-opacity duration-700" style={{ opacity: url ? 1 : 0, isolation: "isolate", maskImage: "linear-gradient(#000 20%, transparent)", WebkitMaskImage: "linear-gradient(#000 20%, transparent)" }}>
      {url && (
        <>
          <img src={url} alt="" className="h-full w-full origin-top scale-125 object-cover object-top opacity-50" style={{ filter: "grayscale(1) blur(70px) contrast(1.25) brightness(1.1)" }} />
          <div className="absolute inset-0" style={{ background: "#2d4296", mixBlendMode: "color" }} />
        </>
      )}
    </div>
  );
}

/** The mark alone, breathing in and out while something loads. */
export function Loader({ label = "Loading" }: { label?: string }) {
  return (
    <div className="flex flex-col items-center gap-4 py-16" role="status" aria-label={label}>
      <svg width="64" height="62" viewBox="36 26 197 189" fill="currentColor" className="breathe text-white" aria-hidden>
        <path d={MARK} />
      </svg>
    </div>
  );
}

/** Mark and wordmark, from the design kit. */
export function Logo() {
  return (
    <svg width="116" height="24" viewBox="36 26 914 189" role="img" aria-label="trUeGC" fill="currentColor">
      <path d={MARK} />
      <g transform="translate(243.38 19.12) scale(0.3576)">
        {WORD.map((d) => (
          <path key={d} d={d} />
        ))}
      </g>
    </svg>
  );
}
