import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Quest } from "@truegc/contracts";
import { expectedPhrase, findPhrase } from "./match";

const said = (...texts: string[]) => ({ segments: texts.map((text, i) => ({ startSec: i * 2, text })) });
const phrase = "Hai si tu la Hackstage";

describe("findPhrase", () => {
  it("ignores diacritics, case and punctuation, and returns when it was said", () => {
    assert.deepEqual(findPhrase(said("Salut!", "Hai și tu, la HACKSTAGE!"), phrase), { startSec: 2 });
  });
  it("accepts one wrong letter in a long word and one filler word", () => {
    assert.ok(findPhrase(said("hai si tu la hakstage"), phrase));
    assert.ok(findPhrase(said("hai si tu aaa la hackstage"), phrase));
  });
  it("rejects a missing word, another order, another sentence and silence", () => {
    assert.equal(findPhrase(said("hai si tu"), phrase), null);
    assert.equal(findPhrase(said("la Hackstage hai si tu"), phrase), null);
    assert.equal(findPhrase(said("ce faceti baieti"), phrase), null);
    assert.equal(findPhrase({ segments: [] }, phrase), null);
  });
});

describe("expectedPhrase", () => {
  const quest = { said: "alt text" } as Quest;
  it("takes the quoted words of the criterion, else the quest field", () => {
    assert.equal(expectedPhrase(quest, { id: "c", type: "phrase", description: 'Says "hai" out loud' }), "hai");
    assert.equal(expectedPhrase(quest, { id: "c", type: "phrase", description: "Spune „hai noroc” tare" }), "hai noroc");
    assert.equal(expectedPhrase(quest, { id: "c", type: "phrase", description: "Says the slogan" }), "alt text");
  });
});
