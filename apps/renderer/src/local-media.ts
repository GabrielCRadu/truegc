// Downloads the clips (and logo) of a timeline to a temp dir and serves them
// from a local http server during the render. Remotion then reads clips from
// localhost instead of the network, so a slow or flaky connection cannot
// time out a render halfway.

import { spawn } from "node:child_process";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, mkdtemp, rename, rm, stat } from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { Timeline } from "@truegc/contracts";

const DOWNLOAD_TIMEOUT_MS = 4 * 60_000; // per try
const DOWNLOAD_TRIES = 3; // in total
// A clamped clip keeps at least this much (or its whole source if shorter).
const MIN_CLIP_SEC = 0.5;

/** Error thrown when the caller's AbortSignal fires. */
export class RenderCancelledError extends Error {
  constructor() {
    super("renderCut: render was cancelled");
    this.name = "RenderCancelledError";
  }
}

export function throwIfCancelled(signal?: AbortSignal): void {
  if (signal?.aborted) throw new RenderCancelledError();
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new RenderCancelledError());
    const onAbort = () => {
      clearTimeout(timer);
      reject(new RenderCancelledError());
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/** Downloads `url` to `dest`; returns the response content-type. */
async function download(url: string, dest: string, signal?: AbortSignal): Promise<string> {
  // The network to storage drops now and then: retry a few times.
  for (let attempt = 1; ; attempt++) {
    throwIfCancelled(signal);
    try {
      return await downloadOnce(url, dest, signal);
    } catch (err) {
      throwIfCancelled(signal);
      if (attempt >= DOWNLOAD_TRIES) throw err;
      console.warn(`renderCut: download failed, retry ${attempt}/${DOWNLOAD_TRIES - 1}: ${err}`);
      await sleep(2000 * attempt, signal);
    }
  }
}

async function downloadOnce(url: string, dest: string, signal?: AbortSignal): Promise<string> {
  const timeout = AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS);
  const res = await fetch(url, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
  if (!res.ok || !res.body) throw new Error(`download ${res.status}: ${url.split("?")[0]}`);
  await pipeline(Readable.fromWeb(res.body as any), createWriteStream(dest));
  return res.headers.get("content-type") ?? "";
}

const TYPE_EXT: Array<[RegExp, string]> = [
  [/^image\/svg/, ".svg"],
  [/^image\/png/, ".png"],
  [/^image\/jpe?g/, ".jpg"],
  [/^image\/webp/, ".webp"],
  [/^image\/gif/, ".gif"],
  [/^video\/mp4/, ".mp4"],
  [/^video\/quicktime/, ".mov"],
  [/^video\/webm/, ".webm"],
];
const KNOWN_EXT = new Set([".svg", ".png", ".jpg", ".jpeg", ".webp", ".gif", ".mp4", ".mov", ".webm"]);

// Extension for a downloaded file: from the content-type when it is a known
// media type, else from the url, else a default.
function pickExt(type: string, url: string, fallback: string): string {
  const t = type.toLowerCase().trim();
  for (const [re, ext] of TYPE_EXT) if (re.test(t)) return ext;
  const urlExt = path.extname(new URL(url).pathname).toLowerCase();
  return KNOWN_EXT.has(urlExt) ? urlExt : fallback;
}

function contentType(file: string): string {
  const ext = path.extname(file).toLowerCase();
  if (ext === ".mov") return "video/quicktime";
  if (ext === ".webm") return "video/webm";
  if (ext === ".svg") return "image/svg+xml";
  if (ext === ".png") return "image/png";
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".webp") return "image/webp";
  if (ext === ".gif") return "image/gif";
  return "video/mp4";
}

// Parses a single "bytes=a-b", "bytes=a-" or "bytes=-n" range.
// Returns null for no (or an unparsable) range, "invalid" for 416.
function parseRange(header: string | undefined, size: number): { start: number; end: number } | "invalid" | null {
  const m = /^bytes=(\d*)-(\d*)$/.exec((header ?? "").trim());
  if (!m || (!m[1] && !m[2])) return null;
  let start: number;
  let end: number;
  if (!m[1]) {
    const n = Number(m[2]); // suffix: the last n bytes
    if (n === 0) return "invalid";
    start = Math.max(0, size - n);
    end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  }
  if (start >= size || end < start) return "invalid";
  return { start, end };
}

function serveDir(dir: string): Promise<http.Server> {
  const server = http.createServer(async (req, res) => {
    try {
      const name = path.basename(decodeURIComponent((req.url ?? "/").split("?")[0]!));
      const file = path.join(dir, name);
      const info = await stat(file).catch(() => null);
      if (!info || !info.isFile()) return void res.writeHead(404).end();
      const size = info.size;
      const headers = {
        "Content-Type": contentType(name),
        "Accept-Ranges": "bytes",
        "Access-Control-Allow-Origin": "*",
      };
      const range = parseRange(req.headers.range, size);
      if (range === "invalid") {
        return void res.writeHead(416, { "Content-Range": `bytes */${size}` }).end();
      }
      let stream;
      if (range) {
        const { start, end } = range;
        res.writeHead(206, { ...headers, "Content-Length": end - start + 1, "Content-Range": `bytes ${start}-${end}/${size}` });
        stream = createReadStream(file, { start, end });
      } else {
        res.writeHead(200, { ...headers, "Content-Length": size });
        stream = createReadStream(file);
      }
      stream.on("error", () => res.destroy());
      res.on("close", () => stream.destroy());
      stream.pipe(res);
    } catch {
      if (res.headersSent) res.destroy();
      else res.writeHead(400).end();
    }
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

/** Media duration in seconds (video stream, else container), or null. */
function probeDuration(input: string, signal?: AbortSignal): Promise<number | null> {
  return new Promise((resolve) => {
    const child = spawn(
      "ffprobe",
      [
        "-v", "error",
        "-select_streams", "v:0",
        "-show_entries", "stream=duration:format=duration",
        "-of", "json",
        input,
      ],
      { windowsHide: true, signal },
    );
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.on("error", () => resolve(null));
    child.on("close", (code) => {
      if (code !== 0) return resolve(null);
      try {
        const j = JSON.parse(out) as { streams?: Array<{ duration?: string }>; format?: { duration?: string } };
        const d = Number(j.streams?.[0]?.duration ?? j.format?.duration);
        resolve(Number.isFinite(d) && d > 0 ? d : null);
      } catch {
        resolve(null);
      }
    });
  });
}

/**
 * Clamp a clip segment into [0, duration] so the render never asks for
 * frames past the end of the source (which freezes the last frame). If the
 * clamp leaves less than MIN_CLIP_SEC, the start moves back to keep that
 * much. Returns null when nothing is left.
 */
export function clampSegment(
  startSec: number,
  endSec: number,
  duration: number,
): { startSec: number; endSec: number } | null {
  const wanted = Math.max(0, endSec - startSec);
  let start = Math.max(0, startSec);
  const end = Math.min(endSec, duration);
  const minLen = Math.min(MIN_CLIP_SEC, wanted, duration);
  if (end - start < minLen) start = Math.max(0, end - minLen);
  if (end - start <= 0) return null;
  return { startSec: start, endSec: end };
}

const isRemote = (url: string) => /^https?:/i.test(url) && !/^https?:\/\/(localhost|127\.0\.0\.1)[:/]/i.test(url);

/**
 * Run `fn` with a copy of the timeline whose urls point at local files and
 * whose clip segments are clamped to the real clip durations. The temp dir
 * is removed afterwards, also on error or cancel.
 */
export async function withLocalMedia<T>(
  timeline: Timeline,
  fn: (local: Timeline) => Promise<T>,
  signal?: AbortSignal,
): Promise<T> {
  throwIfCancelled(signal);
  await mkdir(os.tmpdir(), { recursive: true });
  const dir = await mkdtemp(path.join(os.tmpdir(), "truegc-media-"));
  let server: http.Server | null = null;
  try {
    server = await serveDir(dir);
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const localUrl = new Map<string, string>(); // remote url -> local url
    const localFile = new Map<string, string>(); // remote url -> file path
    const urls = [...new Set(timeline.clips.map((c) => c.url))].filter(isRemote);
    const logo = timeline.brand.logoUrl;
    if (logo && isRemote(logo) && !urls.includes(logo)) urls.push(logo);

    // One failed clip fails the render: stop the other downloads too, and
    // wait for all of them to settle before the temp dir is removed.
    const stopAll = new AbortController();
    const dlSignal = signal ? AbortSignal.any([signal, stopAll.signal]) : stopAll.signal;
    const results = await Promise.allSettled(
      urls.map(async (url, i) => {
        const tmp = path.join(dir, `m${i}.part`);
        try {
          const type = await download(url, tmp, dlSignal);
          const name = `m${i}${pickExt(type, url, url === logo ? ".png" : ".mp4")}`;
          await rename(tmp, path.join(dir, name));
          localUrl.set(url, `${base}/${name}`);
          localFile.set(url, path.join(dir, name));
        } catch (err) {
          if (url === logo && !dlSignal.aborted) {
            console.warn(`renderCut: logo download failed, skipping: ${err}`);
            return;
          }
          stopAll.abort();
          throw err;
        }
      }),
    );
    throwIfCancelled(signal);
    const failed = results.find(
      (r): r is PromiseRejectedResult => r.status === "rejected" && !(r.reason instanceof RenderCancelledError),
    );
    if (failed) throw failed.reason;

    const local: Timeline = structuredClone(timeline);
    for (const c of local.clips) c.url = localUrl.get(c.url) ?? c.url;
    if (logo && isRemote(logo)) {
      if (localUrl.has(logo)) local.brand.logoUrl = localUrl.get(logo);
      else delete local.brand.logoUrl;
    }

    // Clamp segments to the real durations (probe each source once).
    const durations = new Map<string, Promise<number | null>>();
    const probed = await Promise.all(
      local.clips.map((c, i) => {
        const input = localFile.get(timeline.clips[i]!.url) ?? c.url;
        if (!durations.has(input)) durations.set(input, probeDuration(input, signal));
        return durations.get(input)!;
      }),
    );
    throwIfCancelled(signal);
    local.clips = local.clips.flatMap((c, i) => {
      const duration = probed[i];
      if (duration == null) return [c]; // unknown: keep as is
      const seg = clampSegment(c.startSec, c.endSec, duration);
      if (!seg) {
        console.warn(`renderCut: clip ${c.submissionId} has nothing left after clamping to ${duration}s, dropped`);
        return [];
      }
      if (seg.startSec !== c.startSec || seg.endSec !== c.endSec) {
        console.warn(
          `renderCut: clip ${c.submissionId} ${c.startSec}-${c.endSec}s clamped to ` +
            `${seg.startSec.toFixed(2)}-${seg.endSec.toFixed(2)}s (source ${duration.toFixed(2)}s)`,
        );
      }
      return [{ ...c, ...seg }];
    });

    return await fn(local);
  } finally {
    server?.closeAllConnections();
    server?.close();
    await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}
