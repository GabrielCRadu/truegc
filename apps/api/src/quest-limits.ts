// Time window and places of a sidequest. Pure, so it is easy to test.

import { MIN_CUT_SCORE, type Analysis, type Quest, type SubmissionStatus } from "@truegc/contracts";

/** A clip that was announced but never arrived holds its place this long. */
export const RESERVATION_MS = 15 * 60_000;

export interface Holder {
  attendeeId: string;
  status: SubmissionStatus;
  createdAt: string;
}

export const holdsPlace = (s: Holder, now = Date.now()) =>
  s.status !== "REJECTED" && !(s.status === "UPLOADED" && now - Date.parse(s.createdAt) > RESERVATION_MS);

/** One place per person, however many times they retried. */
export const placeHolders = (subs: Holder[], now = Date.now()) => new Set(subs.filter((s) => holdsPlace(s, now)).map((s) => s.attendeeId));

export const isClosed = (q: Pick<Quest, "closesAt">, now = Date.now()) => !!q.closesAt && now >= Date.parse(q.closesAt);

export const closingTime = (durationMin: number | null | undefined, now = Date.now()) =>
  durationMin ? new Date(now + durationMin * 60_000).toISOString() : null;

/** Why a clip cannot be used in the video at all, or null. */
export function unusableReason(a: Analysis): string | null {
  if (!a.quality.ok) return `quality: ${a.quality.reason ?? "low quality"}`;
  if (a.safety.rejected) return `safety: ${a.safety.reason ?? "not allowed"}`;
  if (!a.safety.brandSafe) return `not usable: ${a.safety.reason ?? "not safe for the brand"}`;
  if (a.score < MIN_CUT_SCORE) return `not usable: ${a.summary || "does not do the quest"}`;
  return null;
}
