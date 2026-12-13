// Downloads the media of a timeline (clips, logo, music, transition sound,
// brand font) to a temp dir and serves them from a local http server during
// the render. Remotion then reads them from localhost instead of the
// network, so a slow or flaky connection cannot time out a render halfway.

import { spawn } from "node:child_process";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, mkdtemp, rename, rm, stat } from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { Layer, Timeline } from "@truegc/contracts";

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
  [/^audio\/(mpeg|mp3)\b/, ".mp3"],
  [/^audio\/(mp4|x-m4a|m4a)\b/, ".m4a"],
  [/^audio\/(aac|x-aac|aacp)\b/, ".aac"],
  [/^audio\/(wav|x-wav|wave|vnd\.wave)\b/, ".wav"],
  [/^(font|application\/(x-)?font)[-\/]woff2\b/, ".woff2"],
  [/^(font|application\/(x-)?font)[-\/]woff\b/, ".woff"],
  [/^(font\/(ttf|sfnt)|application\/(x-)?font-(ttf|truetype))\b/, ".ttf"],
  [/^(font\/otf|application\/(x-)?font-(otf|opentype)|application\/vnd\.ms-opentype)\b/, ".otf"],
];
const KNOWN_EXT = new Set([
  ".svg", ".png", ".jpg", ".jpeg", ".webp", ".gif", ".mp4", ".mov", ".webm",
  ".mp3", ".m4a", ".aac", ".wav", ".ttf", ".otf", ".woff", ".woff2",
]);

// Extension for a downloaded file: from the content-type when it is a known
// media type, else from the url, else a default.
export function pickExt(type: string, url: string, fallback: string): string {
  const t = type.toLowerCase().trim();
  for (const [re, ext] of TYPE_EXT) if (re.test(t)) return ext;
  const urlExt = path.extname(new URL(url).pathname).toLowerCase();
  return KNOWN_EXT.has(urlExt) ? urlExt : fallback;
}

const EXT_TYPE: Record<string, string> = {
  ".mov": "video/quicktime",
  ".webm": "video/webm",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".mp3": "audio/mpeg",
  ".m4a": "audio/mp4",
  ".aac": "audio/aac",
  ".wav": "audio/wav",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

export function contentType(file: string): string {
  return EXT_TYPE[path.extname(file).toLowerCase()] ?? "video/mp4";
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

/** True when the file has an audio stream ffprobe can read. */
function probeHasAudio(input: string, signal?: AbortSignal): Promise<boolean> {
  return new Promise((resolve) => {
    const child = spawn(
      "ffprobe",
      ["-v", "error", "-select_streams", "a", "-show_entries", "stream=index", "-of", "csv=p=0", input],
      { windowsHide: true, signal },
    );
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    child.on("error", () => resolve(false));
    child.on("close", (code) => resolve(code === 0 && out.trim().length > 0));
  });
}

const isRemote = (url: string) => /^https?:/i.test(url) && !/^https?:\/\/(localhost|127\.0\.0\.1)[:/]/i.test(url);

// What a downloaded url is used for. Clips are required (a failed clip fails
// the render); the others are optional: on failure the feature is dropped.
type MediaKind = "clip" | "logo" | "music" | "sound" | "font";

const DEFAULT_EXT: Record<MediaKind, string> = {
  clip: ".mp4",
  logo: ".png",
  music: ".mp3",
  sound: ".wav",
  font: ".ttf",
};

/** The remote urls of a timeline to download, each with what it is used for. */
export function mediaToDownload(timeline: Timeline): Map<string, MediaKind> {
  const media = new Map<string, MediaKind>();
  const add = (url: string | undefined, kind: MediaKind) => {
    if (!url || !isRemote(url)) return;
    // A url used as a clip stays required even if also used for something else.
    if (!media.has(url) || kind === "clip") media.set(url, kind);
  };
  for (const c of timeline.clips) add(c.url, "clip");
  add(timeline.brand.logoUrl, "logo");
  add(timeline.music?.url, "music");
  add(timeline.transition?.soundUrl, "sound");
  add(timeline.brand.fontUrl, "font");
  for (const f of timeline.edit?.fonts ?? []) add(f.url, "font");
  for (const layer of timeline.edit?.layers ?? []) if (layer.type === "image") add(layer.src, "logo");
  return media;
}

/**
 * Point the optional media of `local` at their local copies, or drop the
 * feature when the download failed (`localUrl` has no entry). Urls that were
 * not downloaded (already local) are kept.
 */
export function applyOptionalMedia(local: Timeline, localUrl: ReadonlyMap<string, string>): void {
  const resolve = (url: string | undefined, what: string): string | undefined => {
    if (!url || !isRemote(url)) return url;
    const found = localUrl.get(url);
    if (!found) console.warn(`renderCut: ${what} not available, rendering without it`);
    return found;
  };
  const logo = resolve(local.brand.logoUrl, "logo");
  if (logo) local.brand.logoUrl = logo;
  else delete local.brand.logoUrl;
  const font = resolve(local.brand.fontUrl, "brand font");
  if (font) local.brand.fontUrl = font;
  else delete local.brand.fontUrl;
  if (local.edit) {
    local.edit.fonts = local.edit.fonts.flatMap((f) => {
      const url = resolve(f.url, `font ${f.family}`);
      return url ? [{ ...f, url }] : [];
    });
    local.edit.layers = local.edit.layers.flatMap<Layer>((layer) => {
      if (layer.type !== "image") return [layer];
      const src = resolve(layer.src, `picture ${layer.id}`);
      return src ? [{ ...layer, src }] : [];
    });
  }
  if (local.music) {
    const music = resolve(local.music.url, "music");
    if (music) local.music = { ...local.music, url: music };
    else delete local.music;
  }
  if (local.transition?.soundUrl) {
    const sound = resolve(local.transition.soundUrl, "transition sound");
    if (sound) local.transition = { ...local.transition, soundUrl: sound };
    else local.transition = { kind: local.transition.kind };
  }
}

/**
 * Run `fn` with a copy of the timeline whose urls point at local files and
 * whose clip segments are clamped to the real clip durations. The temp dir
 * is removed afterwards, also on error or cancel. Clips are required; the
 * logo, music, transition sound and brand font are optional: if one cannot
 * be downloaded (or a song / sound has no audio) it is left out with a
 * warning.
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
    const media = [...mediaToDownload(timeline)];

    // One failed clip fails the render: stop the other downloads too, and
    // wait for all of them to settle before the temp dir is removed.
    const stopAll = new AbortController();
    const dlSignal = signal ? AbortSignal.any([signal, stopAll.signal]) : stopAll.signal;
    const results = await Promise.allSettled(
      media.map(async ([url, kind], i) => {
        const tmp = path.join(dir, `m${i}.part`);
        try {
          const type = await download(url, tmp, dlSignal);
          const name = `m${i}${pickExt(type, url, DEFAULT_EXT[kind])}`;
          const file = path.join(dir, name);
          await rename(tmp, file);
          if ((kind === "music" || kind === "sound") && !(await probeHasAudio(file, dlSignal))) {
            throw new Error(`no audio stream in ${url.split("?")[0]}`);
          }
          localUrl.set(url, `${base}/${name}`);
          localFile.set(url, file);
        } catch (err) {
          if (kind !== "clip" && !dlSignal.aborted) {
            console.warn(`renderCut: ${kind} download failed, skipping: ${err}`);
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
    applyOptionalMedia(local, localUrl);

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
