import assert from "node:assert/strict";
import { test } from "node:test";
import { RIBBON_INK, RIBBONS, ribbonFor } from "../src/shades.ts";

const light = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

test("writing stays readable on every ribbon", () => {
  for (const shade of RIBBONS) assert.ok((light(shade) + 0.05) / (light(RIBBON_INK) + 0.05) >= 7, shade);
});

test("neighbouring tickets get different shades and the list cycles", () => {
  for (let i = 0; i < 20; i++) assert.notEqual(ribbonFor(i), ribbonFor(i + 1));
  assert.equal(ribbonFor(RIBBONS.length), ribbonFor(0));
});
