import assert from "node:assert/strict";
import { test } from "node:test";
import { signedUp } from "../src/join.ts";

const clip = (questId: string, state: string, at: number) => ({ questId, state, createdAt: new Date(at).toISOString() });

test("a sign-up holds the place until the clip is refused", () => {
  assert.deepEqual([...signedUp({ a: 100 }, [])], ["a"]);
  assert.deepEqual([...signedUp({ a: 100 }, [clip("a", "REJECTED", 200)])], []);
  assert.deepEqual([...signedUp({ a: 100 }, [clip("a", "SCORED", 200), clip("a", "REJECTED", 300)])], ["a"]);
});

test("signing up again after a refusal takes a place again", () => {
  assert.deepEqual([...signedUp({ a: 500 }, [clip("a", "REJECTED", 200)])], ["a"]);
});

test("a clip that was not refused counts even without a stored sign-up", () => {
  assert.deepEqual([...signedUp({}, [clip("b", "CHECKING", 200), clip("c", "REJECTED", 200)])], ["b"]);
});
