// How long a quest stays open and how many places are left.
//
// The API sends `closesAt`, `spots` and `taken`; MOCK shows invented numbers
// instead for quests without them (for design work only).
import { t } from "./i18n";

export const MOCK = false;

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

export type AvailabilityFields = {
  id: string;
  createdAt?: string;
  closesAt?: string | null;
  durationMin?: number | null;
  spots?: number | null;
  taken?: number;
};

export type Availability = {
  opensAt: number;
  closesAt: number | null;
  spots: number | null;
  taken: number;
  mock: boolean;
};

const SAMPLES = [
  { lasts: 45 * MIN, spots: 20, taken: 17 },
  { lasts: 5 * HOUR + 12 * MIN, spots: 50, taken: 12 },
  { lasts: 3 * DAY, spots: null, taken: 0 },
];

/**
 * `index` is the quest's place in its campaign, `campaign` the campaign's place
 * in the list (only so that invented deadlines differ); `startedAt` is when the
 * app opened.
 */
export function availabilityOf(quest: AvailabilityFields, index: number, startedAt: number, now: number, mock = MOCK, campaign = 0): Availability | null {
  if (quest.closesAt != null || quest.spots != null) {
    return {
      opensAt: quest.closesAt && quest.durationMin ? Date.parse(quest.closesAt) - quest.durationMin * 60_000 : quest.createdAt ? Date.parse(quest.createdAt) : startedAt,
      closesAt: quest.closesAt ? Date.parse(quest.closesAt) : null,
      spots: quest.spots ?? null,
      taken: quest.taken ?? 0,
      mock: false,
    };
  }
  if (!mock) return null;
  const base = SAMPLES[index % SAMPLES.length]!;
  const sample = { ...base, lasts: base.lasts + campaign * 7 * HOUR };
  // Starts over when it runs out, so a long demo never shows a closed quest.
  const closesAt = startedAt + (Math.floor(Math.max(0, now - startedAt) / sample.lasts) + 1) * sample.lasts;
  return { opensAt: closesAt - sample.lasts * 1.6, closesAt, spots: sample.spots, taken: sample.taken, mock: true };
}

export const isClosed = (a: Availability, now: number) => a.closesAt !== null && now >= a.closesAt;
export const isFull = (a: Availability) => a.spots !== null && a.taken >= a.spots;
/** Only real numbers stop anyone. The API has the last word in any case. */
export const isBlocked = (a: Availability | null, now: number) => !!a && !a.mock && (isClosed(a, now) || isFull(a));

/** Share of the open time still ahead, 0..1. */
export function timeShare(a: Availability, now: number): number {
  if (a.closesAt === null || a.closesAt <= a.opensAt) return 1;
  return Math.min(1, Math.max(0, (a.closesAt - now) / (a.closesAt - a.opensAt)));
}

export type TimeKind = "none" | "days" | "hours" | "minutes" | "closed";

const two = (n: number) => String(n).padStart(2, "0");

export function timeLeft(closesAt: number | null, now: number): { kind: TimeKind; text: string } {
  if (closesAt === null) return { kind: "none", text: "" };
  const left = closesAt - now;
  if (left <= 0) return { kind: "closed", text: t.quests.closed };
  if (left < HOUR) return { kind: "minutes", text: t.quests.leftClock(`${two(Math.floor(left / MIN))}:${two(Math.floor(left / 1000) % 60)}`) };
  if (left <= 2 * DAY) return { kind: "hours", text: t.quests.left(Math.floor(left / HOUR), Math.floor(left / MIN) % 60) };
  const at = new Date(closesAt);
  return { kind: "days", text: t.quests.until(t.quests.weekdays[at.getDay()]!, `${two(at.getHours())}:${two(at.getMinutes())}`) };
}

export function soonest(times: (number | null)[]): number | null {
  const known = times.filter((x): x is number => x !== null);
  return known.length ? Math.min(...known) : null;
}

/** Closing soonest first, then no deadline, then closed or full. Otherwise as given. */
export function byUrgency<T>(items: T[], of: (item: T) => { closesAt: number | null; blocked: boolean }): T[] {
  const rank = (item: T) => {
    const { closesAt, blocked } = of(item);
    return blocked ? [2, 0] : closesAt === null ? [1, 0] : [0, closesAt];
  };
  return [...items].sort((a, b) => rank(a)[0]! - rank(b)[0]! || rank(a)[1]! - rank(b)[1]!);
}
