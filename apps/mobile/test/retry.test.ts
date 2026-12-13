import assert from "node:assert/strict";
import { test } from "node:test";
import { delayFor, isTransient, withRetry } from "../src/retry.ts";

const http = (status: number) => Object.assign(new Error(String(status)), { status });
const run = async (errors: unknown[], attempts = 3) => {
  const waits: number[] = [];
  let calls = 0;
  const result = await withRetry(
    async () => {
      const error = errors[calls++];
      if (error) throw error;
      return "ok";
    },
    { attempts, sleep: async (ms) => void waits.push(ms), random: () => 1 },
  ).then(
    (value) => value,
    (error) => error,
  );
  return { result, calls, waits };
};

test("tries again on a dropped connection or a busy server, waiting longer each time", async () => {
  const r = await run([new TypeError("Network request failed"), http(503)]);
  assert.equal(r.result, "ok");
  assert.equal(r.calls, 3);
  assert.deepEqual(r.waits, [1000, 2000]);
});

test("gives up after the last attempt with the last error", async () => {
  const r = await run([http(500), http(502), http(504)]);
  assert.equal(r.result.status, 504);
  assert.equal(r.calls, 3);
});

test("never repeats a request the server refused", async () => {
  for (const status of [400, 401, 404, 409]) assert.equal((await run([http(status)])).calls, 1);
  assert.equal(isTransient(http(429)), true);
});

test("waits are capped and spread out so phones do not come back together", () => {
  assert.equal(delayFor(10, () => 1), 15_000);
  assert.equal(delayFor(10, () => 0), 7_500);
});
