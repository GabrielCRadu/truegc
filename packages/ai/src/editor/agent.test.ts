import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Timeline } from "@truegc/contracts";
import { runEditorAgent, type AgentInput } from "./agent";
import { siteIcons } from "./site-assets";

const input: AgentInput = {
  timeline: {
    questId: "q1",
    template: "hook-content-cta",
    clips: [{ submissionId: "s1", url: "http://x/s1.mp4", startSec: 0, endSec: 6, role: "hook" }],
    captions: [{ text: "Dance", startSec: 0, endSec: 6 }],
    brand: { primaryColor: "#111111", accentColor: "#ff3366", font: "Inter", ctaText: "Join" },
  },
  clips: [{ submissionId: "s1", url: "http://x/s1.mp4", quest: "Dance", durationSec: 10, summary: "Dancing" }],
};

/** A Messages API that calls the given tools one turn at a time, then stops. */
function claude(calls: [string, unknown][]) {
  const seen: any[] = [];
  const fn: typeof fetch = async (_url, init) => {
    seen.push(JSON.parse(String(init?.body)));
    const call = calls[seen.length - 1];
    return Response.json({
      id: `msg_${seen.length}`,
      type: "message",
      role: "assistant",
      model: "claude-opus-5-5",
      content: call ? [{ type: "tool_use", id: `t${seen.length}`, name: call[0], input: call[1] }] : [{ type: "text", text: "Gata." }],
      stop_reason: call ? "tool_use" : "end_turn",
      usage: { input_tokens: 1, output_tokens: 1 },
    });
  };
  return { fn, seen };
}

describe("runEditorAgent", () => {
  it("refuses to run without an Anthropic API key", async () => {
    const { fn, seen } = claude([]);
    await assert.rejects(runEditorAgent(input, { apiKey: "", fetch: fn }), /ANTHROPIC_API_KEY/);
    assert.equal(seen.length, 0);
  });

  it("applies its tool calls to a copy of the draft", async () => {
    const { fn, seen } = claude([
      ["look_at_clip", { clip: 1, times: [1] }],
      ["trim_clip", { clip: 1, startSec: 2, endSec: 8 }],
      ["put_text", { id: "a", text: "Hai", font: "Sora", size: 120, startSec: 0, endSec: 2, x: 50, y: 40, color: "#ffffff" }],
      ["load_font", { family: "Sora" }],
      ["put_text", { id: "a", text: "Hai", font: "Sora", size: 120, startSec: 0, endSec: 2, x: 50, y: 40, color: "#ffffff" }],
      ["put_svg", { id: "mark", svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><image href="asset:icon"/></svg>', width: 30, startSec: 0, endSec: 3, x: 50, y: 20 }],
      ["design_end_card", { background: "#000000" }],
    ]);
    const { timeline, notes, usage } = await runEditorAgent(
      { ...input, website: "https://example.org" },
      {
        apiKey: "test-key",
        fetch: fn,
        frame: async () => Buffer.from("jpeg"),
        font: async () => "https://fonts.gstatic.com/s/sora.ttf",
        icons: async () => [{ name: "icon", about: "icon", src: "data:image/png;base64,AAAA" }],
      },
    );
    Timeline.parse(timeline);
    assert.equal(notes, "Gata.");
    assert.equal(usage.turns, 8);
    assert.equal(timeline.clips[0]!.startSec, 2);
    assert.equal(timeline.captions[0]!.endSec, 6);
    assert.equal(timeline.edit!.hideCaptions, true); // never asked for
    assert.deepEqual(timeline.edit!.layers.map((l) => l.id), ["a", "mark"]);
    const mark = timeline.edit!.layers[1]!;
    assert.ok(mark.type === "image" && decodeURIComponent(mark.src).includes("data:image/png;base64,AAAA"));
    assert.equal(timeline.edit!.endCardBackground, "#000000");
    // The text before its font was loaded was refused.
    assert.equal(seen[3].messages.at(-1).content[0].is_error, true);
    assert.equal(input.timeline.clips[0]!.startSec, 0);
    assert.ok(!JSON.stringify(seen[0]).includes("http://x/"));
  });
});

describe("restraint", () => {
  it("holds the limits and passes the manual to the model", async () => {
    const text = (id: string) => ({ id, text: "Dance", font: "Inter", size: 80, startSec: 0, endSec: 4, x: 50, y: 30, color: "#ffffff" });
    const { fn, seen } = claude([
      ...["a", "b", "c", "d", "e"].map((id): [string, unknown] => ["put_text", text(id)]),
      ["style_clip", { clip: 1, color: { hueRotate: 90 } }],
    ]);
    const { timeline } = await runEditorAgent({ ...input, manual: "JVBERi0=" }, { apiKey: "test-key", fetch: fn });
    assert.equal(timeline.edit!.layers.length, 4);
    assert.equal(timeline.clips[0]!.look, undefined);
    assert.equal(seen[0].messages[0].content[0].source.media_type, "application/pdf");
  });
});

describe("variety", () => {
  it("sends a repetitive edit back once", async () => {
    const two: AgentInput = {
      ...input,
      timeline: { ...input.timeline, clips: [input.timeline.clips[0]!, { ...input.timeline.clips[0]!, submissionId: "s2", role: "cta" }] },
      clips: [input.clips[0]!, { ...input.clips[0]!, submissionId: "s2" }],
    };
    const head = (id: string, startSec: number) => ({ id, text: "Dance", font: "Inter", size: 120, startSec, endSec: startSec + 5, x: 50, y: 80, color: "#ffffff" });
    const { fn, seen } = claude([
      ["put_text", head("a", 0)],
      ["put_text", head("b", 6)],
      ["finish", { thumbnailSec: 1 }],
    ]);
    await runEditorAgent(two, { apiKey: "test-key", fetch: fn });
    assert.match(JSON.stringify(seen[3].messages.at(-1)), /same place/);
    assert.equal(seen.length, 5);
    assert.match(JSON.stringify(seen[4].messages), /still repetitive/);
  });
});

describe("siteIcons", () => {
  it("takes the vector icon and refuses private addresses", async () => {
    const fn: typeof fetch = async (url) =>
      String(url).endsWith(".svg")
        ? new Response("<svg/>", { headers: { "content-type": "image/svg+xml" } })
        : new Response('<link rel="icon" href="/a.png" sizes="32x32"><link rel="icon" href="/i.svg">');
    const [icon] = await siteIcons("https://example.org", fn);
    assert.equal(icon!.svg, "<svg/>");
    await assert.rejects(siteIcons("http://127.0.0.1:8787", fn), /public/);
  });
});
