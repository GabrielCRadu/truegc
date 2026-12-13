import assert from "node:assert/strict";
import { test } from "node:test";
import { availabilityOf, byUrgency, filmBlock, soonest, timeLeft } from "../src/availability.ts";

const MIN = 60_000;
const HOUR = 60 * MIN;
const now = new Date(2026, 11, 13, 10, 0, 0).getTime(); // a Sunday, local time

test("says how long is left in the words for that distance", () => {
  assert.deepEqual(timeLeft(null, now), { kind: "none", text: "" });
  assert.deepEqual(timeLeft(now + 56 * HOUR, now), { kind: "days", text: "până marți, 18:00" });
  assert.deepEqual(timeLeft(now + 5 * HOUR + 12 * MIN, now), { kind: "hours", text: "mai sunt 5 h 12 min" });
  assert.deepEqual(timeLeft(now + 24 * MIN + 31_000, now), { kind: "minutes", text: "mai sunt 24:31" });
  assert.deepEqual(timeLeft(now, now), { kind: "closed", text: "Închisă" });
});

test("orders campaigns: closing first, then open ended, closed or full last", () => {
  const list = [
    { id: "none", closesAt: null, blocked: false },
    { id: "late", closesAt: now + 9 * HOUR, blocked: false },
    { id: "shut", closesAt: now - 1, blocked: true },
    { id: "soon", closesAt: now + HOUR, blocked: false },
  ];
  assert.deepEqual(byUrgency(list, (c) => c).map((c) => c.id), ["soon", "late", "none", "shut"]);
  assert.equal(soonest([null, now + 5, now + 2]), now + 2);
  assert.equal(soonest([null]), null);
});

test("only what the server sends is shown: no numbers, nothing", () => {
  assert.equal(availabilityOf({ id: "q" }, now), null);
  const a = availabilityOf({ id: "q", closesAt: new Date(now + HOUR).toISOString(), spots: 2, taken: 1 }, now)!;
  assert.deepEqual([a.closesAt, a.spots, a.taken], [now + HOUR, 2, 1]);
});

test("says why filming is not possible, the way the API would", () => {
  const quest = (taken: number, closes = now + HOUR) => availabilityOf({ id: "q", closesAt: new Date(closes).toISOString(), spots: 2, taken }, now)!;
  assert.equal(filmBlock(null, now, false), null);
  assert.equal(filmBlock(quest(1), now, false), null);
  assert.equal(filmBlock(quest(2), now, false), "full");
  // One place per person: a clip already sent cannot be followed by another.
  assert.equal(filmBlock(quest(2), now, true), "sent");
  assert.equal(filmBlock(quest(0, now - 1), now, false), "closed");
  assert.equal(filmBlock(availabilityOf({ id: "q", closesAt: new Date(now + HOUR).toISOString() }, now)!, now, true), null);
});
