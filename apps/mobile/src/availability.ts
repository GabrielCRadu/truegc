// How long a quest stays open and how many places are left, as the API says:
// `closesAt`, `spots` and `taken`. A quest without them shows nothing.
import { t } from "./i18n";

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
};

/** `startedAt` stands in for the start of the window when the quest does not say. */
export function availabilityOf(quest: AvailabilityFields, startedAt: number): Availability | null {
  if (quest.closesAt == null && quest.spots == null) return null;
  return {
    opensAt: quest.closesAt && quest.durationMin ? Date.parse(quest.closesAt) - quest.durationMin * 60_000 : quest.createdAt ? Date.parse(quest.createdAt) : startedAt,
    closesAt: quest.closesAt ? Date.parse(quest.closesAt) : null,
    spots: quest.spots ?? null,
    taken: quest.taken ?? 0,
  };
}

export const isClosed = (a: Availability, now: number) => a.closesAt !== null && now >= a.closesAt;
export const isFull = (a: Availability) => a.spots !== null && a.taken >= a.spots;
/**
 * Why this person cannot film the quest, or null. The API has the last word:
 * in a limited quest it takes one clip per person, and the place is taken when
 * the clip is sent.
 */
export function filmBlock(a: Availability | null, now: number, sent: boolean): "closed" | "full" | "sent" | null {
  if (!a) return null;
  if (isClosed(a, now)) return "closed";
  if (a.spots === null) return null;
  return sent ? "sent" : isFull(a) ? "full" : null;
}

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
