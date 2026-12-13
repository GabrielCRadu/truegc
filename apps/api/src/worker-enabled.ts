// Without AI_MODE=real the analysis returns random scores. That is fine in
// memory, never on the shared database: there such a server processes nothing.
export function workerEnabled(env: { WORKER?: string; AI_MODE?: string }, store: "supabase" | "memory"): boolean {
  if (env.WORKER === "off") return false;
  return store === "memory" || env.AI_MODE === "real";
}
