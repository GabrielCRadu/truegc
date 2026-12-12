import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { createGeminiPort } from "./gemini";
import { parseGeminiJson } from "./parse";

const reply = (body: unknown, init: ResponseInit = {}) => new Response(JSON.stringify(body), init);
const answer = { candidates: [{ content: { parts: [{ text: "thinking", thought: true }, { text: "{\"a\":1}" }] } }] };

function fakeFetch(handler: (url: string, init: RequestInit) => Response) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fn = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return handler(url, init);
  }) as unknown as typeof fetch;
  return { fn, calls };
}

describe("createGeminiPort (fake fetch, no real calls)", () => {
  let dir: string;
  let clip: string;
  before(async () => {
    dir = await mkdtemp(join(tmpdir(), "truegc-gemini-"));
    clip = join(dir, "c.mp4");
    await writeFile(clip, "bytes");
  });
  after(() => rm(dir, { recursive: true, force: true }));

  it("sends a small clip inline and returns the text without thoughts", async () => {
    const f = fakeFetch(() => reply(answer));
    const text = await createGeminiPort({ apiKey: "k", model: "m", fetch: f.fn }).generate(clip, "PROMPT");
    assert.equal(text, "{\"a\":1}");
    assert.equal(f.calls.length, 1);
    assert.match(f.calls[0]!.url, /models\/m:generateContent$/);
    assert.ok(!f.calls[0]!.url.includes("key="));
    assert.match(String(f.calls[0]!.init.body), /inline_data.*PROMPT.*responseJsonSchema/);
  });

  it("uploads a large clip, waits until ACTIVE and deletes it afterwards", async () => {
    let polls = 0;
    const f = fakeFetch((url, init) => {
      if (url.endsWith("/upload/v1beta/files")) return reply({}, { headers: { "x-goog-upload-url": "https://up" } });
      if (url === "https://up") return reply({ file: { name: "files/1", uri: "u", state: "PROCESSING" } });
      if (init.method === "DELETE") return reply({});
      if (url.endsWith("files/1")) return reply({ name: "files/1", uri: "u", state: ++polls > 1 ? "ACTIVE" : "PROCESSING" });
      return reply(answer);
    });
    await createGeminiPort({ apiKey: "k", fetch: f.fn, inlineMaxBytes: 1, pollMs: 1 }).generate(clip, "p");
    assert.equal(polls, 2);
    assert.equal(f.calls.at(-1)!.init.method, "DELETE");
  });

  it("fails fast on a quota error", async () => {
    const f = fakeFetch(() => reply({}, { status: 429 }));
    await assert.rejects(createGeminiPort({ apiKey: "k", fetch: f.fn }).generate(clip, "p"), /gemini quota exceeded/);
    assert.equal(f.calls.length, 1);
  });

  it("retries an overloaded model and then gives up", async () => {
    let n = 0;
    const ok = fakeFetch(() => (++n < 2 ? reply({}, { status: 503 }) : reply(answer)));
    await createGeminiPort({ apiKey: "k", fetch: ok.fn, retryMs: 1 }).generate(clip, "p");
    assert.equal(ok.calls.length, 2);
    const down = fakeFetch(() => reply({}, { status: 503 }));
    await assert.rejects(createGeminiPort({ apiKey: "k", fetch: down.fn, retryMs: 1 }).generate(clip, "p"), /503/);
    assert.equal(down.calls.length, 3);
  });

  it("turns a safety block into a rejected verdict", async () => {
    const f = fakeFetch(() => reply({ promptFeedback: { blockReason: "PROHIBITED_CONTENT" } }));
    const out = parseGeminiJson(await createGeminiPort({ apiKey: "k", fetch: f.fn }).generate(clip, "p"));
    assert.equal(out.safety.rejected, true);
  });

  it("needs an api key", () => {
    assert.throws(() => createGeminiPort({ apiKey: "" }), /GEMINI_API_KEY/);
  });
});
