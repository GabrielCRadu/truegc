import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { withFallback } from "./fallback";

const fail = (message: string) => Promise.reject(new Error(message));

describe("withFallback", () => {
  const run = (errors: Record<string, string>, opts: { pauseMs?: number } = {}) => {
    const tried: string[] = [];
    const result = withFallback(["smart", "cheap"], (model) => {
      tried.push(model);
      return errors[model] ? fail(errors[model]!) : Promise.resolve(model);
    }, opts);
    return { result, tried };
  };

  it("uses the first model when it works", async () => {
    const { result, tried } = run({});
    assert.equal(await result, "smart");
    assert.deepEqual(tried, ["smart"]);
  });
  it("falls back on quota, overload and time-out", async () => {
    for (const error of ["gemini quota exceeded", "gemini HTTP 503: busy", "gemini HTTP 404: no model", "The operation was aborted due to timeout"]) {
      assert.equal(await run({ smart: error }).result, "cheap");
    }
  });
  it("does not fall back on a bad request", async () => {
    const { result, tried } = run({ smart: "gemini HTTP 400: bad" });
    await assert.rejects(result, /400/);
    assert.deepEqual(tried, ["smart"]);
  });
  it("waits and tries everything once more when every model is out of quota", async () => {
    const { result, tried } = run({ smart: "gemini quota exceeded", cheap: "gemini quota exceeded" }, { pauseMs: 1 });
    await assert.rejects(result, /quota/);
    assert.deepEqual(tried, ["smart", "cheap", "smart", "cheap"]);
  });
});
