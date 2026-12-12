import { serve } from "@hono/node-server";
import { createApp } from "./app.ts";
import { depsFromEnv } from "./deps.ts";
import { createPipeline } from "./pipeline.ts";

const port = Number(process.env.API_PORT ?? 8787);
const deps = depsFromEnv();
const pipeline = createPipeline(deps, {
  clipTimeoutMs: Number(process.env.CLIP_TIMEOUT_SEC ?? 180) * 1000,
  renderTimeoutMs: Number(process.env.RENDER_TIMEOUT_SEC ?? 600) * 1000,
});
const app = createApp({ ...deps, pipeline });

serve({ fetch: app.fetch, port }, (info) => {
  console.log(`api on http://localhost:${info.port} (store: ${deps.store.kind})`);
});

pipeline
  .recover()
  .then((r) => {
    if (r.submissions || r.cuts) {
      console.log(`recovered ${r.submissions} submissions, ${r.cuts} cuts`);
    }
  })
  .catch((e) => console.error("recover failed:", e));
