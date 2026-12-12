// Run the real pipeline on clips: pnpm --filter @truegc/ai analyze <clip...>
// Uses one Gemini request per new clip (cached afterwards).
import { resolve } from "node:path";
import type { Quest } from "@truegc/contracts";
import { analyzeClip } from "../src/index";

const quest: Quest = {
  id: "cli",
  organiserId: "cli",
  title: "Main stage energy",
  description: "Film the crowd and show us your best moment.",
  criteria: [
    { id: "c1", type: "visual", description: "People or a crowd are visible" },
    { id: "c2", type: "action", description: "Someone talks, dances or gestures" },
  ],
  brand: null,
  createdAt: new Date().toISOString(),
};

process.env.AI_MODE = "real";
for (const clip of process.argv.slice(2)) {
  console.log(clip, JSON.stringify(await analyzeClip(resolve(clip), quest, "cli"), null, 2));
}
