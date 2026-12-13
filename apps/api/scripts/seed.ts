// Seeds demo data into the live Supabase project. Safe to re-run: fixed ids,
// upserts. Fixture clips are uploaded and inserted as PROCESSING, so the API
// scores them on its next start.
//
// Usage:
//   pnpm --filter @truegc/api seed                 clips from fixtures/clips
//   pnpm --filter @truegc/api seed -- --clips DIR  clips from another folder
//   pnpm --filter @truegc/api seed -- --reset      re-process seeded clips

import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";
import type { Criterion } from "@truegc/contracts";
import { retryFetch } from "../src/retry-fetch.ts";

export const SEED = {
  organiserId: "00000000-0000-0000-0000-000000000001",
  attendeeIds: [
    "00000000-0000-0000-0000-000000000101",
    "00000000-0000-0000-0000-000000000102",
    "00000000-0000-0000-0000-000000000103",
  ],
  questIds: [
    "00000000-0000-0000-0000-000000001001",
    "00000000-0000-0000-0000-000000001002",
  ],
} as const;

const args = process.argv.slice(2);
const reset = args.includes("--reset");
const clipsArg = args[args.indexOf("--clips") + 1];
const repoRoot = resolve(import.meta.dirname, "..", "..", "..");
const clipsDir =
  args.includes("--clips") && clipsArg
    ? resolve(clipsArg)
    : join(repoRoot, "fixtures", "clips");

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error("SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY missing");
const db = createClient(url, key, { auth: { persistSession: false }, global: { fetch: retryFetch } });

function must<T>(res: { data: T; error: unknown }, what: string): T {
  if (res.error) throw new Error(`${what}: ${JSON.stringify(res.error)}`);
  return res.data;
}

// Stable uuid from a string, so re-seeding the same file keeps its id.
function stableUuid(s: string): string {
  const h = createHash("sha1").update(s).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

const LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
<circle cx="256" cy="256" r="240" fill="#ff3366"/>
<text x="256" y="300" font-family="Arial, sans-serif" font-size="150" font-weight="700" fill="#ffffff" text-anchor="middle">tGC</text>
</svg>`;

async function main() {
  // Users
  must(
    await db.from("users").upsert([
      { id: SEED.organiserId, role: "organiser", name: "Demo Organiser" },
      { id: SEED.attendeeIds[0], role: "attendee", name: "Ana" },
      { id: SEED.attendeeIds[1], role: "attendee", name: "Mihai" },
      { id: SEED.attendeeIds[2], role: "attendee", name: "Ioana" },
    ]),
    "users",
  );

  // Brand logo
  must(
    await db.storage.from("brand").upload("seed/logo.svg", LOGO_SVG, {
      contentType: "image/svg+xml",
      upsert: true,
    }),
    "logo upload",
  );
  const logoUrl = db.storage.from("brand").getPublicUrl("seed/logo.svg").data.publicUrl;

  // Quests (criteria fixed here so seeding needs no AI keys)
  const q1Criteria: Criterion[] = [
    { id: "c1", type: "visual", description: "The main stage or a crowd is visible" },
    { id: "c2", type: "action", description: "The attendee dances or jumps" },
    { id: "c3", type: "brand", description: "The festival logo or a branded item is visible" },
  ];
  const q2Criteria: Criterion[] = [
    { id: "c1", type: "phrase", description: 'Says "trUeGC, let\'s go!" out loud' },
    { id: "c2", type: "visual", description: "The speaker's face is visible" },
  ];
  must(
    await db.from("quests").upsert([
      {
        id: SEED.questIds[0],
        organiser_id: SEED.organiserId,
        title: "Main stage energy",
        description:
          "Film the crowd at the main stage and show us your best dance move. Bonus if the festival logo is in the shot.",
        criteria: q1Criteria,
      },
      {
        id: SEED.questIds[1],
        organiser_id: SEED.organiserId,
        title: "Say the magic words",
        description: 'Look into the camera and shout "trUeGC, let\'s go!"',
        criteria: q2Criteria,
      },
    ]),
    "quests",
  );

  must(
    await db.from("brands").upsert(
      SEED.questIds.map((questId) => ({
        quest_id: questId,
        logo_url: logoUrl,
        primary_color: "#111111",
        accent_color: "#ff3366",
        font: "Inter",
        cta_text: "Join the quest at trUeGC",
      })),
    ),
    "brands",
  );

  // Fixture clips -> quest 1
  const files = existsSync(clipsDir)
    ? readdirSync(clipsDir).filter((f) => /\.(mp4|mov)$/i.test(f)).sort()
    : [];
  if (files.length === 0) console.log(`no clips in ${clipsDir}, skipping submissions`);

  // Skip clips already in storage with the same size (uploads are slow).
  const existing = must(
    await db.storage.from("uploads").list("seed", { limit: 1000 }),
    "list seed clips",
  ) as { name: string; metadata?: { size?: number } }[];
  const storedSize = new Map(existing.map((o) => [o.name, o.metadata?.size]));

  for (const [i, file] of files.entries()) {
    const id = stableUuid(`seed:${file}`);
    const storagePath = `seed/${file}`;
    const bytes = readFileSync(join(clipsDir, file));
    if (storedSize.get(file) !== bytes.length) {
      must(
        await db.storage.from("uploads").upload(storagePath, bytes, {
          contentType: file.toLowerCase().endsWith(".mov") ? "video/quicktime" : "video/mp4",
          upsert: true,
        }),
        `upload ${file}`,
      );
    }
    const row = {
      id,
      quest_id: SEED.questIds[0],
      attendee_id: SEED.attendeeIds[i % SEED.attendeeIds.length],
      status: "PROCESSING",
      storage_path: storagePath,
    };
    if (reset) {
      must(
        await db.from("submissions").upsert({
          ...row,
          score: null,
          brand_safe: null,
          reject_reason: null,
          analysis: null,
          updated_at: new Date().toISOString(),
        }),
        `submission ${file}`,
      );
    } else {
      must(
        await db.from("submissions").upsert(row, { onConflict: "id", ignoreDuplicates: true }),
        `submission ${file}`,
      );
    }
    console.log("clip", file, "->", id);
  }

  console.log(`seeded: 4 users, 2 quests, ${files.length} clips`);
}

await main();
