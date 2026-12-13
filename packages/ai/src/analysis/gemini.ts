// Real GeminiPort over the REST API (no SDK).
import { readFile, stat } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { z } from "zod";
import type { GeminiPort } from "./gemini-port";
import { GeminiResponse } from "./parse";
import { withFallback } from "./fallback";

const API = "https://generativelanguage.googleapis.com";
export const DEFAULT_MODEL = "gemini-flash-lite-latest";
/** A request with inline data must stay under 20 MB; base64 adds a third. */
const INLINE_MAX_BYTES = 14 * 1024 * 1024;
const DEADLINE_MS = 180_000;

export interface GeminiOptions {
  apiKey: string;
  model?: string;
  fetch?: typeof fetch;
  inlineMaxBytes?: number;
  pollMs?: number;
  retryMs?: number;
  /** Cheaper model that answers when `model` cannot. */
  fallbackModel?: string;
  /** When every model is out of quota: wait this long and try once more. */
  quotaPauseMs?: number;
}

type UploadedFile = { name: string; uri: string; state: string };
type Generated = {
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[];
  promptFeedback?: { blockReason?: string };
};

/** Gemini refused to look at the clip: that is a safety verdict, not an error. */
const blocked = (reason: string) =>
  JSON.stringify({
    safety: { rejected: true, brandSafe: false, reason: `blocat de Gemini (${reason})` },
    criteria: [],
    roles: { hook: 0, content: 0, cta: 0 },
    bestSegment: { startSec: 0, endSec: 0 },
    summary: "Blocat de filtrul de siguranță al modelului",
  });

/** Authenticated request with a short retry on overload. */
export function createCaller(apiKey: string, http: typeof fetch = fetch, retryMs = 5000) {
  return async function call(url: string, init: RequestInit): Promise<Response> {
    const send = () => http(url, { ...init, headers: { "x-goog-api-key": apiKey, ...init.headers } });
    let res = await send();
    // Overload (500, 503) is usually brief. A quota error (429) is never retried.
    for (let i = 1; i <= 2 && (res.status === 500 || res.status === 503); i++) {
      await sleep(retryMs * i, undefined, { signal: init.signal ?? undefined });
      res = await send();
    }
    if (res.status === 429) throw new Error("gemini quota exceeded");
    if (!res.ok) throw new Error(`gemini HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
    return res;
  };
}

/** One text-only call that must answer with JSON matching `schema`. */
export async function generateJson(prompt: string, schema: z.ZodType, options: GeminiOptions): Promise<unknown> {
  const { apiKey, model = DEFAULT_MODEL, fetch: http, retryMs = 2000 } = options;
  const { $schema: _, ...json } = z.toJSONSchema(schema);
  const call = createCaller(apiKey, http, retryMs);
  const models = [model, options.fallbackModel ?? model];
  const res = await withFallback(models, (m) =>
    call(`${API}/v1beta/models/${m}:generateContent`, {
      method: "POST",
      signal: AbortSignal.timeout(30_000),
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: "application/json", responseJsonSchema: json },
      }),
    }),
  );
  const data = (await res.json()) as Generated;
  return JSON.parse(data.candidates?.[0]?.content?.parts?.filter((p) => !p.thought).map((p) => p.text ?? "").join("") ?? "");
}

export function createGeminiPort(options: GeminiOptions): GeminiPort {
  const { apiKey, model = DEFAULT_MODEL, inlineMaxBytes = INLINE_MAX_BYTES, pollMs = 1000, retryMs = 5000 } = options;
  const http = options.fetch ?? fetch;
  if (!apiKey) throw new Error("GEMINI_API_KEY is not set");

  const call = createCaller(apiKey, http, retryMs);

  async function upload(bytes: Buffer<ArrayBuffer>, mimeType: string, signal: AbortSignal): Promise<UploadedFile> {
    const start = await call(`${API}/upload/v1beta/files`, {
      method: "POST",
      signal,
      headers: {
        "content-type": "application/json",
        "x-goog-upload-protocol": "resumable",
        "x-goog-upload-command": "start",
        "x-goog-upload-header-content-length": String(bytes.length),
        "x-goog-upload-header-content-type": mimeType,
      },
      body: JSON.stringify({ file: { display_name: "clip" } }),
    });
    const url = start.headers.get("x-goog-upload-url");
    if (!url) throw new Error("gemini upload: no upload url");
    const done = await call(url, {
      method: "POST",
      signal,
      headers: { "x-goog-upload-offset": "0", "x-goog-upload-command": "upload, finalize" },
      body: bytes,
    });
    return ((await done.json()) as { file: UploadedFile }).file;
  }

  return {
    model,
    async generate(filePath, prompt, opts = {}) {
      // Room for one slow model, the backup and the quota pause.
      const deadline = AbortSignal.timeout(DEADLINE_MS * 2);
      const signal = opts.signal ? AbortSignal.any([opts.signal, deadline]) : deadline;
      const mimeType = /\.mov$/i.test(filePath) ? "video/quicktime" : "video/mp4";
      const { size } = await stat(filePath);
      const bytes = await readFile(filePath, { signal });

      let uploaded: UploadedFile | undefined;
      try {
        let media: object;
        if (size <= inlineMaxBytes) {
          media = { inline_data: { mime_type: mimeType, data: bytes.toString("base64") } };
        } else {
          uploaded = await upload(bytes, mimeType, signal);
          let file = uploaded;
          while (file.state === "PROCESSING") {
            await sleep(pollMs, undefined, { signal });
            file = (await (await call(`${API}/v1beta/${file.name}`, { signal })).json()) as UploadedFile;
          }
          if (file.state !== "ACTIVE") throw new Error(`gemini file is ${file.state}`);
          media = { file_data: { mime_type: mimeType, file_uri: file.uri } };
        }

        if (opts.fps) media = { ...media, videoMetadata: { fps: opts.fps } };
        const { $schema: _, ...schema } = z.toJSONSchema(opts.schema ?? GeminiResponse);
        const body = JSON.stringify({
          ...(opts.system ? { systemInstruction: { parts: [{ text: opts.system }] } } : {}),
          contents: [{ role: "user", parts: [media, { text: prompt }] }],
          generationConfig: { responseMimeType: "application/json", responseJsonSchema: schema },
        });
        const res = await withFallback(
          [model, options.fallbackModel ?? model],
          (m) =>
            call(`${API}/v1beta/models/${m}:generateContent`, {
              method: "POST",
              signal: AbortSignal.any([signal, AbortSignal.timeout(DEADLINE_MS)]),
              headers: { "content-type": "application/json" },
              body,
            }),
          { pauseMs: options.quotaPauseMs, signal },
        );
        const data = (await res.json()) as Generated;
        if (data.promptFeedback?.blockReason) return blocked(data.promptFeedback.blockReason);
        const parts = data.candidates?.[0]?.content?.parts ?? [];
        return parts.filter((p) => !p.thought).map((p) => p.text ?? "").join("");
      } finally {
        // Do not leave attendee footage on Google's side.
        if (uploaded) {
          await call(`${API}/v1beta/${uploaded.name}`, { method: "DELETE", signal: AbortSignal.timeout(10_000) }).catch(() => {});
        }
      }
    },
  };
}
