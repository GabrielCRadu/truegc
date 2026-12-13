import { randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, stat, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { Readable } from "node:stream";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import {
  Brand,
  CreateQuestInput,
  CreateSubmissionInput,
  UserRole,
  type CreateSubmissionResponse,
  type Quest,
} from "@truegc/contracts";
import { isClosed, placeHolders, RESERVATION_MS } from "./quest-limits.ts";
import type { Ai, Files, Renderer, Store } from "./ports.ts";
import { DEFAULT_ORGANISER_ID } from "./ports.ts";
import type { Pipeline } from "./pipeline.ts";
import { ApiError, badRequest, conflict, notFound } from "./errors.ts";
import { registerExportRoutes } from "./export.ts";
import type { MediaTools } from "./export-media.ts";
import { registerCampaignRoutes } from "./campaign-routes.ts";
import { registerAuthRoutes } from "./auth-routes.ts";
import type { Auth } from "./auth.ts";

export interface AppDeps {
  /** Video conversion for the Resolve export (tests replace it). */
  media?: MediaTools;
  store: Store;
  files: Files;
  ai: Ai;
  renderer?: Renderer;
  pipeline: Pipeline;
  auth?: Auth;
  /** Set when files are stored on local disk (no Supabase). */
  localFiles?: { pathFor(bucket: string, key: string): string };
}

async function parseBody<T extends z.ZodType>(req: Request, schema: T): Promise<z.infer<T>> {
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    throw badRequest("body must be JSON");
  }
  const r = schema.safeParse(json);
  if (!r.success) throw badRequest("invalid body", r.error.issues);
  return r.data;
}

const isUuid = (s: string | undefined): s is string => !!s && z.guid().safeParse(s).success;

/** Route ids are uuids; anything else is simply not found (not a db error). */
function idParam(value: string, what: string): string {
  if (!isUuid(value)) throw notFound(what);
  return value;
}

const TYPES: Record<string, string> = {
  ".mov": "video/quicktime",
  ".webm": "video/webm",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
  ".wav": "audio/wav",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};
const contentTypeFor = (p: string) => TYPES[(/\.[a-z0-9]+$/i.exec(p)?.[0] ?? "").toLowerCase()] ?? "video/mp4";

const VIDEO_EXT: Record<string, string> = {
  "video/mp4": ".mp4",
  "video/quicktime": ".mov",
  "video/webm": ".webm",
};

export function createApp(deps: AppDeps) {
  const { store, files, ai, pipeline } = deps;
  const app = new Hono();

  app.use("*", cors());

  // Every body is a small JSON, except the video bytes of the local file store.
  const jsonLimit = bodyLimit({ maxSize: 1024 * 1024, onError: (c) => c.json({ error: "request body too large" }, 413) });
  app.use("*", (c, next) => (c.req.path.startsWith("/local-files/") ? next() : jsonLimit(c, next)));

  app.onError((err, c) => {
    if (err instanceof ApiError) {
      return c.json({ error: err.message, details: err.details }, err.status);
    }
    console.error(err);
    return c.json({ error: err instanceof Error ? err.message : "internal error" }, 500);
  });
  app.notFound((c) => c.json({ error: "route not found" }, 404));

  const getQuestOr404 = async (id: string) => {
    const q = await store.getQuest(idParam(id, "quest"));
    if (!q) throw notFound("quest");
    return q;
  };

  // Places are counted and taken in one step: one request at a time per quest.
  const queues = new Map<string, Promise<unknown>>();
  const oneAtATime = <T>(key: string, job: () => Promise<T>): Promise<T> => {
    const next = (queues.get(key) ?? Promise.resolve()).then(job, job);
    queues.set(key, next.catch(() => {}));
    return next;
  };

  /** Throws when this person cannot get (or keep) a place in the quest. */
  const checkPlace = async (quest: Quest, attendeeId: string, ownId?: string) => {
    if (isClosed(quest)) throw conflict("quest is closed");
    if (!quest.spots) return;
    const others = (await store.listQuestSubmissions(quest.id)).filter((s) => s.id !== ownId);
    if (others.some((s) => s.attendeeId === attendeeId && (s.status === "PROCESSING" || s.status === "SCORED"))) {
      throw conflict("you already have a place in this quest");
    }
    const holders = placeHolders(others);
    if (!holders.has(attendeeId) && holders.size >= quest.spots) throw conflict("quest is full");
  };

  app.get("/health", (c) => c.json({ ok: true, store: store.kind }));

  // ---------- Terms ----------

  app.get("/terms", async (c) => {
    const terms = await store.getTerms(c.req.query("lang") ?? "ro");
    if (!terms) throw notFound("terms");
    return c.json(terms);
  });

  // ---------- Sign-in ----------

  registerAuthRoutes(app, deps, parseBody);

  // ---------- Users ----------

  app.get("/users", async (c) => {
    const role = c.req.query("role");
    if (role !== undefined && !UserRole.safeParse(role).success) throw badRequest("bad role");
    return c.json(await store.listUsers(role as UserRole | undefined));
  });

  // ---------- Quests ----------

  app.post("/quests", async (c) => {
    const input = await parseBody(c.req.raw, CreateQuestInput);
    const organiserId = c.req.header("x-organiser-id") || DEFAULT_ORGANISER_ID;
    if (!isUuid(organiserId)) throw badRequest("x-organiser-id must be a user id (uuid)");
    const organiser = await store.getUser(organiserId);
    if (organiser?.role !== "organiser") throw badRequest("unknown organiser");
    const criteria = await ai.questToCriteria(`${input.title}\n\n${input.description}`);
    const quest = await store.createQuest({
      organiserId,
      title: input.title,
      description: input.description,
      criteria,
    });
    if (input.brand) await store.setBrand(quest.id, input.brand);
    return c.json(await getQuestOr404(quest.id), 201);
  });

  app.get("/quests", async (c) => c.json(await store.listQuests()));

  app.get("/quests/:id", async (c) => c.json(await getQuestOr404(c.req.param("id"))));

  app.put("/quests/:id/brand", async (c) => {
    const id = c.req.param("id");
    await getQuestOr404(id);
    await store.setBrand(id, await parseBody(c.req.raw, Brand));
    return c.json(await getQuestOr404(id));
  });

  app.get("/quests/:id/submissions", async (c) => {
    const id = c.req.param("id");
    await getQuestOr404(id);
    return c.json(await store.listQuestSubmissions(id));
  });

  // ---------- Submissions ----------

  app.post("/submissions", async (c) => {
    const input = await parseBody(c.req.raw, CreateSubmissionInput);
    if (!input.contentType.startsWith("video/")) throw badRequest("contentType must be a video type");
    const target = await getQuestOr404(input.questId);
    if (target.status === "DRAFT") throw conflict("quest is not published yet");
    const user = isUuid(input.attendeeId) ? await store.getUser(input.attendeeId) : null;
    if (!user) throw notFound("attendee");

    const body: CreateSubmissionResponse = await oneAtATime(input.questId, async () => {
      await checkPlace(target, input.attendeeId);
      const id = randomUUID();
      const storagePath = `${input.questId}/${id}${VIDEO_EXT[input.contentType] ?? ".mp4"}`;
      const uploadUrl = await files.createUploadUrl(storagePath, input.contentType);
      const submission = await store.createSubmission({ id, questId: input.questId, attendeeId: input.attendeeId, storagePath });
      return { submission, uploadUrl };
    });
    return c.json(body, 201);
  });

  app.get("/submissions", async (c) => {
    const attendeeId = c.req.query("attendeeId");
    if (!attendeeId) throw badRequest("attendeeId query param required");
    if (!isUuid(attendeeId)) return c.json([]);
    return c.json(await store.listAttendeeSubmissions(attendeeId));
  });

  app.get("/submissions/:id", async (c) => {
    const s = await store.getSubmission(idParam(c.req.param("id"), "submission"));
    if (!s) throw notFound("submission");
    return c.json(s);
  });

  app.get("/submissions/:id/video", async (c) => {
    const s = await store.getSubmission(idParam(c.req.param("id"), "submission"));
    if (!s) throw notFound("submission");
    if (s.fileDeleted) throw notFound("clip was deleted:");
    return c.redirect(await files.playbackUrl(s.storagePath, 3600), 302);
  });

  app.post("/submissions/:id/done", async (c) => {
    const s = await store.getSubmission(idParam(c.req.param("id"), "submission"));
    if (!s) throw notFound("submission");
    if (s.status !== "UPLOADED") throw conflict(`submission is ${s.status}, expected UPLOADED`);
    if (!(await files.exists(s.storagePath))) {
      throw conflict("file not uploaded yet: PUT it to the uploadUrl first");
    }
    const updated = await oneAtATime(s.questId, async () => {
      // A reservation that ran out has to win its place again.
      if (Date.now() - Date.parse(s.createdAt) > RESERVATION_MS) await checkPlace(await getQuestOr404(s.questId), s.attendeeId, s.id);
      return store.updateSubmission(s.id, { status: "PROCESSING" });
    });
    pipeline.enqueueSubmission(s.id);
    return c.json(updated, 202);
  });

  // ---------- Cuts ----------

  app.post("/quests/:id/cuts", async (c) => {
    const quest = await getQuestOr404(c.req.param("id"));
    // A double click must not queue a second 3 minute render.
    const running = (await store.listCuts(quest.id)).find((x) => x.status === "RENDERING");
    if (running) return c.json(running, 202);
    const cut = await store.createCut(quest.id);
    pipeline.enqueueCut(cut.id);
    return c.json(cut, 202);
  });

  app.get("/quests/:id/cuts", async (c) => {
    const id = c.req.param("id");
    await getQuestOr404(id);
    return c.json(await store.listCuts(id));
  });

  app.get("/cuts/:id", async (c) => {
    const cut = await store.getCut(idParam(c.req.param("id"), "cut"));
    if (!cut) throw notFound("cut");
    return c.json(cut);
  });

  app.post("/cuts/:id/approve", async (c) => {
    const cut = await store.getCut(idParam(c.req.param("id"), "cut"));
    if (!cut) throw notFound("cut");
    if (cut.status !== "READY") throw conflict(`cut is ${cut.status}, expected READY`);
    const approved = await store.updateCut(cut.id, { status: "APPROVED", approvedAt: new Date().toISOString() });
    if (cut.campaignId) await store.updateCampaign(cut.campaignId, { stage: "READY" });
    return c.json(approved);
  });

  registerCampaignRoutes(app, {
    ai,
    renderer: deps.renderer,
    store,
    files,
    pipeline,
    parseBody: (req, schema) => parseBody(req, schema) as Promise<any>,
    idParam,
    isUuid,
  });
  registerExportRoutes(app, { store, files, idParam, media: deps.media });

  // ---------- Local file storage (only without Supabase) ----------

  const local = deps.localFiles;
  if (local) {
    const keyOf = (path: string, bucket: string) =>
      decodeURIComponent(path.slice(`/local-files/${bucket}/`.length));

    app.put("/local-files/:bucket/*", async (c) => {
      const bucket = c.req.param("bucket");
      const p = local.pathFor(bucket, keyOf(c.req.path, bucket));
      await mkdir(dirname(p), { recursive: true });
      await writeFile(p, Buffer.from(await c.req.arrayBuffer()));
      return c.json({ ok: true });
    });

    app.get("/local-files/:bucket/*", async (c) => {
      const bucket = c.req.param("bucket");
      const p = local.pathFor(bucket, keyOf(c.req.path, bucket));
      const info = await stat(p).catch(() => null);
      if (!info) throw notFound("file");
      const type = contentTypeFor(p);

      // Range support so video players and Remotion can seek.
      const range = /bytes=(\d*)-(\d*)/.exec(c.req.header("range") ?? "");
      if (range && (range[1] || range[2])) {
        const size = info.size;
        // "bytes=-N" means the last N bytes.
        const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
        const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
        if (start >= size || start > end) {
          return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });
        }
        const stream = Readable.toWeb(createReadStream(p, { start, end })) as ReadableStream;
        return new Response(stream, {
          status: 206,
          headers: {
            "content-type": type,
            "content-length": String(end - start + 1),
            "content-range": `bytes ${start}-${end}/${info.size}`,
            "accept-ranges": "bytes",
          },
        });
      }
      const stream = Readable.toWeb(createReadStream(p)) as ReadableStream;
      return new Response(stream, {
        headers: { "content-type": type, "content-length": String(info.size), "accept-ranges": "bytes" },
      });
    });
  }

  return app;
}
