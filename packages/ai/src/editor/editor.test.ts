import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Timeline, type Analysis, type Brand, type Quest } from "@truegc/contracts";
import { editTimeline } from "./editor";

const quest: Quest = {
  id: "q1",
  organiserId: "o1",
  title: "Dance",
  description: "Dance at the main stage",
  criteria: [],
  brand: null,
  createdAt: "2026-12-12T10:00:00.000Z",
};
const brand: Brand = { primaryColor: "#111111", accentColor: "#ff3366", font: "Inter", ctaText: "Join" };
const analysis: Analysis = {
  submissionId: "s1",
  quality: { blackRatio: 0, blurScore: 5, loudnessLufs: -20, durationSec: 10, ok: true },
  safety: { rejected: false, brandSafe: true },
  criteria: [],
  roles: { hook: 0.8, content: 0.5, cta: 0.1 },
  bestSegment: { startSec: 1, endSec: 6 },
  summary: "Dancing",
  score: 80,
};
const input = { quest, analyses: [analysis], brand, clipUrls: { s1: "http://x/s1.mp4" } };

/** A Messages API that answers with `edit`. */
function claude(edit: unknown) {
  const seen: { auth: string | null; body: any }[] = [];
  const fn: typeof fetch = async (_url, init) => {
    const headers = new Headers(init?.headers);
    seen.push({ auth: headers.get("authorization"), body: JSON.parse(String(init?.body)) });
    return Response.json({
      id: "msg_1",
      type: "message",
      role: "assistant",
      model: "claude-opus-5-5",
      content: [{ type: "text", text: JSON.stringify(edit) }],
      stop_reason: "end_turn",
      usage: { input_tokens: 1, output_tokens: 1 },
    });
  };
  return { fn, seen };
}

describe("editTimeline", () => {
  it("refuses to run without an Anthropic API key", async () => {
    const { fn, seen } = claude({ clips: [], captions: [] });
    await assert.rejects(editTimeline(input, { apiKey: "", fetch: fn }), /ANTHROPIC_API_KEY/);
    assert.equal(seen.length, 0);
  });

  it("signs with the key only and builds a valid timeline", async () => {
    const { fn, seen } = claude({
      clips: [
        { name: "clip1", role: "hook", startSec: 2, endSec: 99 },
        { name: "clip1", role: "cta", startSec: 0, endSec: 3 },
        { name: "clip9", role: "cta", startSec: 0, endSec: 3 },
      ],
      captions: [{ text: "Dance", startSec: 0, endSec: 60 }],
    });
    const timeline = Timeline.parse(await editTimeline(input, { apiKey: "test-key", fetch: fn }));
    assert.deepEqual(timeline.clips, [{ submissionId: "s1", url: "http://x/s1.mp4", startSec: 2, endSec: 10, role: "hook" }]);
    assert.equal(timeline.captions[0]!.endSec, 8);
    // SDK 1.x sends the API key as a bearer token.
    assert.equal(seen[0]!.auth, "Bearer test-key");
    assert.ok(!JSON.stringify(seen[0]!.body).includes("http://x/"));
  });

  it("keeps every clip in the given order when asked", async () => {
    const second = { ...analysis, submissionId: "s2" };
    const { fn } = claude({ clips: [{ name: "clip2", role: "hook", startSec: 0, endSec: 4 }], captions: [] });
    const timeline = await editTimeline(
      { ...input, analyses: [analysis, second], clipUrls: { s1: "http://x/1", s2: "http://x/2" } },
      { apiKey: "test-key", fetch: fn, inOrder: true },
    );
    assert.deepEqual(
      timeline.clips.map((c) => [c.submissionId, c.role, c.startSec, c.endSec]),
      [["s1", "hook", 1, 6], ["s2", "cta", 0, 4]],
    );
  });

  it("fails instead of inventing a cut when the answer names no clip", async () => {
    const { fn } = claude({ clips: [], captions: [] });
    await assert.rejects(editTimeline(input, { apiKey: "test-key", fetch: fn }), /no known clip/);
  });
});
