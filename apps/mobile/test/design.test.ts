// Keeps the type scale short and the spacing on the 4-point grid.
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const files = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : /\.tsx?$/.test(name) ? [path] : [];
  });
const src = join(import.meta.dirname, "..", "src");
const all = files(src).map((path) => ({ path, text: readFileSync(path, "utf8") }));

test("four text sizes and two weights", () => {
  const sizes = new Set(all.flatMap((f) => [...f.text.matchAll(/fontSize: (\d+)/g)].map((m) => Number(m[1]))));
  assert.ok(sizes.size <= 4, `sizes: ${[...sizes].join(" ")}`);
  const weights = new Set(all.flatMap((f) => [...f.text.matchAll(/_(\d00)[A-Z]/g)].map((m) => m[1])));
  assert.ok(weights.size <= 2, `weights: ${[...weights].join(" ")}`);
});

test("spacing sits on the 4-point grid", () => {
  const off = all.flatMap((f) =>
    [...f.text.matchAll(/\b(padding[A-Za-z]*|margin[A-Za-z]*|gap|rowGap|columnGap): (-?\d+)/g)]
      .filter((m) => Number(m[2]) % 4 !== 0)
      .map((m) => `${f.path.slice(src.length + 1)} ${m[0]}`),
  );
  assert.deepEqual(off, []);
});
