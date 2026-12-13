import assert from "node:assert/strict";
import { test } from "node:test";
import { rejectText } from "../src/i18n.ts";

test("tells why a clip was refused, in Romanian", () => {
  assert.match(rejectText("quality: too shaky (score 23)"), /tremură/);
  assert.equal(rejectText("not usable: Nu se vede cafeaua."), "Clipul nu îndeplinește provocarea. Nu se vede cafeaua.");
  // The API's own English fallback is never shown.
  assert.equal(rejectText("not usable: does not do the quest"), "Clipul nu îndeplinește provocarea.");
  assert.equal(rejectText("something new"), "Clipul nu a putut fi folosit.");
});
