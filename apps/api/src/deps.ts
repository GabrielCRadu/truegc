// Builds the dependencies from env: Supabase when keys are set, otherwise
// in-memory store + local disk files.

import { join } from "node:path";
import { tmpdir } from "node:os";
import { createClient } from "@supabase/supabase-js";
import * as realAi from "@truegc/ai";
import type { Ai, Files, Renderer, Store } from "./ports.ts";
import { createMemoryStore } from "./store/memory.ts";
import { createSupabaseStore } from "./store/supabase.ts";
import { createLocalFiles, createSupabaseFiles } from "./files.ts";
import { retryFetch } from "./retry-fetch.ts";
import { createLocalAuth, createSupabaseAuth, type Auth } from "./auth.ts";

export interface Deps {
  store: Store;
  files: Files;
  ai: Ai;
  renderer: Renderer;
  auth: Auth;
  localFiles?: { pathFor(bucket: string, key: string): string };
}

/** Lazy so the API starts fast and works even if the renderer fails to load. */
export function createRealRenderer(): Renderer {
  return {
    async renderCut(timeline, opts) {
      const mod = await import("@truegc/renderer");
      return mod.renderCut(timeline, { signal: opts?.signal });
    },
    async withStills(base, fn) {
      const mod = await import("@truegc/renderer");
      return mod.withStills(base, fn);
    },
  };
}

export function depsFromEnv(env = process.env): Deps {
  const baseUrl = env.API_BASE_URL || `http://localhost:${env.API_PORT || 8787}`;
  const ai: Ai = realAi;
  const renderer = createRealRenderer();

  if (env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY && env.STORE !== "memory") {
    const db = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false },
      global: { fetch: retryFetch },
    });
    const auth = createSupabaseAuth(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
    return { store: createSupabaseStore(db), files: createSupabaseFiles(db), ai, renderer, auth };
  }

  const localFiles = createLocalFiles(
    env.LOCAL_FILES_DIR ?? join(tmpdir(), "truegc", "files"),
    baseUrl,
  );
  return { store: createMemoryStore(), files: localFiles, ai, renderer, localFiles, auth: createLocalAuth() };
}
