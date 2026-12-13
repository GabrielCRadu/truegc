import assert from "node:assert/strict";
import { test } from "node:test";
import { availabilityOf, byUrgency, isBlocked, soonest, timeLeft } from "../src/availability.ts";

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

test("a quest with real fields uses them and can be blocked", () => {
  const real = availabilityOf({ id: "q", closesAt: new Date(now + HOUR).toISOString(), spots: 2, taken: 2 }, 0, now, now)!;
  assert.equal(real.mock, false);
  assert.equal(isBlocked(real, now), true);
  assert.equal(availabilityOf({ id: "q" }, 0, now, now, false), null);
});

test("invented numbers never block filming and never run out", () => {
  for (const later of [0, 50 * MIN, 9 * HOUR, 10 * 24 * HOUR]) {
    for (const index of [0, 1, 2]) {
      const a = availabilityOf({ id: "q" }, index, now, now + later, true)!;
      assert.equal(a.mock, true);
      assert.ok(a.closesAt! > now + later);
      assert.equal(isBlocked(a, now + later), false);
    }
  }
});
