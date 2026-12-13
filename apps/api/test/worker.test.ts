import { test } from "node:test";
import assert from "node:assert/strict";
import { workerEnabled } from "../src/worker-enabled.ts";

test("placeholder scores never reach the live database", () => {
  assert.equal(workerEnabled({ AI_MODE: "real" }, "supabase"), true);
  assert.equal(workerEnabled({}, "supabase"), false);
  assert.equal(workerEnabled({ AI_MODE: "stub" }, "supabase"), false);
  // In memory nothing is kept, so the placeholder is fine.
  assert.equal(workerEnabled({}, "memory"), true);
  assert.equal(workerEnabled({ AI_MODE: "real", WORKER: "off" }, "supabase"), false);
});
