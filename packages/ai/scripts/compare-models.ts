// pnpm --filter @truegc/ai compare-models <quest.json> <clip...>
// Judges each clip with the main and the backup model and lists where they
// disagree. Uses quota: two or three calls per clip per model (cached).
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Quest, MIN_CUT_SCORE } from "@truegc/contracts";
import { createAnalyzer } from "../src/analysis/analyze";
import { fileCache } from "../src/analysis/cache";
import { DEFAULT_MODEL, createGeminiPort } from "../src/analysis/gemini";

const [questFile, ...clips] = process.argv.slice(2);
if (!questFile || clips.length === 0) throw new Error("usage: compare-models <quest.json> <clip...>");
const quest = Quest.parse(JSON.parse(readFileSync(questFile, "utf8")));
const models = [process.env.GEMINI_MODEL || "gemini-flash-latest", process.env.GEMINI_FALLBACK_MODEL || DEFAULT_MODEL];
const cache = fileCache(fileURLToPath(new URL("../.cache", import.meta.url)));
const judges = models.map((model) =>
  createAnalyzer({ gemini: createGeminiPort({ apiKey: process.env.GEMINI_API_KEY ?? "", model }), cache }),
);

let same = 0;
let compared = 0;
for (const clip of clips) {
  try {
    const [a, b] = await Promise.all(judges.map((judge) => judge(clip, quest, "compare")));
    const verdict = (x: typeof a) => `${x!.score >= MIN_CUT_SCORE ? "IN " : "OUT"} score ${x!.score} topic ${x!.topic ?? "-"} pass [${x!.criteria.filter((c) => c.passed).map((c) => c.id)}]`;
    const agree = a!.score >= MIN_CUT_SCORE === b!.score >= MIN_CUT_SCORE && a!.safety.brandSafe === b!.safety.brandSafe;
    compared++;
    if (agree) same++;
    console.log(`${agree ? "SAME" : "DIFF"}  ${clip}\n      ${models[0]}: ${verdict(a!)}\n      ${models[1]}: ${verdict(b!)}`);
  } catch (err) {
    console.log(`SKIP  ${clip}: ${(err as Error).message.split("\n")[0]}`);
  }
}
console.log(`\n${same}/${compared} clips get the same verdict (in or out of a cut)`);
