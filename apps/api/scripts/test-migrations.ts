// Runs every migration against SUPABASE_DB_URL inside one transaction and
// rolls back. Catches SQL errors before a push deploys them.
// Usage: pnpm --filter @truegc/api db:test
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import postgres from "postgres";

class Rollback extends Error {}

const url = process.env.SUPABASE_DB_URL;
if (!url) throw new Error("SUPABASE_DB_URL missing in .env");

const dir = join(import.meta.dirname, "..", "supabase", "migrations");
const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();

const sql = postgres(url, { max: 1, onnotice: () => {} });
try {
  await sql.begin(async (tx) => {
    for (const f of files) {
      await tx.unsafe(readFileSync(join(dir, f), "utf8"));
      console.log("ok  ", f);
    }
    throw new Rollback();
  });
} catch (e) {
  if (!(e instanceof Rollback)) {
    console.error("FAIL", e);
    process.exitCode = 1;
  } else {
    console.log(`all ${files.length} migrations applied cleanly (rolled back)`);
  }
} finally {
  await sql.end();
}

