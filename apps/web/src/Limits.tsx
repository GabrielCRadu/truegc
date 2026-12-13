// How long a sidequest stays open and how many people get a place.

import type { Quest } from "@truegc/contracts";

export const DEFAULT_LIMITS = { durationMin: 120, spots: "20" };

/** From half an hour to one day, as the API accepts. */
const DURATIONS = [
  [30, "30 minutes"],
  [60, "1 hour"],
  [120, "2 hours"],
  [240, "4 hours"],
  [480, "8 hours"],
  [720, "12 hours"],
  [1440, "1 day"],
] as const;

export type Limits = typeof DEFAULT_LIMITS;

/** `spots` is typed text; anything that is not a whole number from 1 means no limit. */
export const limitsBody = (l: Limits) => {
  const spots = Math.floor(Number(l.spots));
  return { durationMin: l.durationMin, spots: spots >= 1 ? Math.min(spots, 1000) : null };
};

export function LimitFields({ value, onChange }: { value: Limits; onChange: (patch: Partial<Limits>) => void }) {
  return (
    <div className="grid grid-cols-2 gap-3">
      <label className="label">
        Open for
        <select className="field" value={value.durationMin} onChange={(e) => onChange({ durationMin: Number(e.target.value) })}>
          {DURATIONS.map(([min, label]) => (
            <option key={min} value={min}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label className="label">
        Places
        <input className="field" type="number" min={1} max={1000} placeholder="no limit" value={value.spots} onChange={(e) => onChange({ spots: e.target.value })} />
      </label>
    </div>
  );
}

/** "12/20 places · closes 18:30", or nothing for a quest without limits. */
export function limitsLine(q: Quest): string {
  const parts: string[] = [];
  if (q.spots) parts.push((q.taken ?? 0) >= q.spots ? `full, ${q.spots} places` : `${q.taken ?? 0}/${q.spots} places`);
  if (q.closesAt) {
    const at = new Date(q.closesAt);
    parts.push(at.getTime() <= Date.now() ? "closed" : `closes ${at.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`);
  }
  return parts.join(" · ");
}
