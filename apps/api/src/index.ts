import { serve } from "@hono/node-server";
import { createApp } from "./app.ts";
import { depsFromEnv } from "./deps.ts";
import { createPipeline } from "./pipeline.ts";

// `||` not `??`: an empty KEY= line in .env must fall back to the default.
const port = Number(process.env.API_PORT || 8787);
const worker = process.env.WORKER !== "off";
const deps = depsFromEnv();
const pipeline = createPipeline(deps, {
  enabled: worker,
  clipTimeoutMs: Number(process.env.CLIP_TIMEOUT_SEC || 600) * 1000,
  renderTimeoutMs: Number(process.env.RENDER_TIMEOUT_SEC || 1200) * 1000,
});
const app = createApp({ ...deps, pipeline });

serve({ fetch: app.fetch, port }, (info) => {
  console.log(
    `api on http://localhost:${info.port} (store: ${deps.store.kind}, worker: ${worker ? "on" : "off"})`,
  );
});

// The worker picks up PROCESSING clips and RENDERING cuts from the DB,
// including ones left by a restart or created by another API instance.
pipeline.startWorker(Number(process.env.WORKER_POLL_SEC || 5) * 1000);
