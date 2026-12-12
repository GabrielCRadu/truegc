// pnpm eval: run the real pipeline on fixtures/clips and compare with
// fixtures/expected.json. Answers are cached, so a rerun costs no quota
// unless the clip, the quest, the prompt or the model changed.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { Criterion, type Quest } from "@truegc/contracts";
import { z } from "zod";
import { Expected, compare } from "../src/eval/compare";
import { analyzeClip } from "../src/index";

const fixtures = resolve(import.meta.dirname, "..", "..", "..", "fixtures");
const file = z
  .object({
    evalQuest: z.object({ title: z.string(), description: z.string(), criteria: z.array(Criterion) }),
    clips: z.record(z.string(), Expected),
  })
  .parse(JSON.parse(readFileSync(join(fixtures, "expected.json"), "utf8")));

const quest: Quest = { ...file.evalQuest, id: "eval", organiserId: "eval", brand: null, createdAt: new Date().toISOString() };
process.env.AI_MODE = "real";

let failed = 0;
for (const [name, expected] of Object.entries(file.clips)) {
  const path = join(fixtures, "clips", name);
  let diffs: string[];
  let detail = "";
  if (!existsSync(path)) diffs = ["file is missing"];
  else {
    try {
      const a = await analyzeClip(path, quest, "eval");
      diffs = compare(expected, a);
      detail = `score ${a.score}`;
    } catch (err) {
      diffs = [`error: ${(err as Error).message.split("\n")[0]}`];
    }
  }
  if (diffs.length) failed++;
  console.log(`${diffs.length ? "FAIL" : "PASS"}  ${name.padEnd(34)} ${detail}`);
  for (const d of diffs) console.log(`        ${d}`);
}

const unlisted = readdirSync(join(fixtures, "clips")).filter((f) => /\.(mp4|mov)$/i.test(f) && !file.clips[f]);
if (unlisted.length) console.log(`not in expected.json: ${unlisted.join(", ")}`);
const total = Object.keys(file.clips).length;
console.log(`${total - failed}/${total} clips pass`);
process.exit(failed ? 1 : 0);
