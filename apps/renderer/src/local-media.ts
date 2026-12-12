// Downloads the clips (and logo) of a timeline to a temp dir and serves them
// from a local http server during the render. Remotion then reads clips from
// localhost instead of the network, so a slow or flaky connection cannot
// time out a render halfway.

import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, mkdtemp, rm, stat } from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { Timeline } from "@truegc/contracts";

const DOWNLOAD_TIMEOUT_MS = 10 * 60_000;

async function download(url: string, dest: string): Promise<void> {
  // The network to storage drops now and then: retry a few times.
  for (let attempt = 1; ; attempt++) {
    try {
      return await downloadOnce(url, dest);
    } catch (err) {
      if (attempt >= 4) throw err;
      console.warn(`renderCut: download failed, retry ${attempt}/3: ${err}`);
      await new Promise((r) => setTimeout(r, 2000 * attempt));
    }
  }
}

async function downloadOnce(url: string, dest: string): Promise<void> {
  const res = await fetch(url, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
  if (!res.ok || !res.body) throw new Error(`download ${res.status}: ${url.split("?")[0]}`);
  await pipeline(Readable.fromWeb(res.body as any), createWriteStream(dest));
}

function contentType(file: string): string {
  if (file.endsWith(".mov")) return "video/quicktime";
  if (file.endsWith(".webm")) return "video/webm";
  if (file.endsWith(".svg")) return "image/svg+xml";
  if (file.endsWith(".png")) return "image/png";
  if (file.endsWith(".jpg") || file.endsWith(".jpeg")) return "image/jpeg";
  return "video/mp4";
}

function serveDir(dir: string): Promise<http.Server> {
  const server = http.createServer(async (req, res) => {
    const name = path.basename(decodeURIComponent((req.url ?? "/").split("?")[0]!));
    const file = path.join(dir, name);
    const info = await stat(file).catch(() => null);
    if (!info) return void res.writeHead(404).end();
    const size = info.size;
    const headers = {
      "Content-Type": contentType(name),
      "Accept-Ranges": "bytes",
      "Access-Control-Allow-Origin": "*",
    };
    const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range ?? "");
    if (m) {
      const start = m[1] ? Number(m[1]) : 0;
      const end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
      if (start >= size) return void res.writeHead(416, { "Content-Range": `bytes */${size}` }).end();
      res.writeHead(206, { ...headers, "Content-Length": end - start + 1, "Content-Range": `bytes ${start}-${end}/${size}` });
      createReadStream(file, { start, end }).pipe(res);
    } else {
      res.writeHead(200, { ...headers, "Content-Length": size });
      createReadStream(file).pipe(res);
    }
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

const isRemote = (url: string) => /^https?:/i.test(url) && !/^https?:\/\/(localhost|127\.0\.0\.1)[:/]/i.test(url);

/** Run `fn` with a copy of the timeline whose urls point at local files. */
export async function withLocalMedia<T>(timeline: Timeline, fn: (local: Timeline) => Promise<T>): Promise<T> {
  await mkdir(os.tmpdir(), { recursive: true });
  const dir = await mkdtemp(path.join(os.tmpdir(), "truegc-media-"));
  const server = await serveDir(dir);
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    const localUrl = new Map<string, string>();
    const urls = [...new Set(timeline.clips.map((c) => c.url))].filter(isRemote);
    const logo = timeline.brand.logoUrl;
    if (logo && isRemote(logo)) urls.push(logo);

    await Promise.all(
      urls.map(async (url, i) => {
        const ext = path.extname(new URL(url).pathname) || ".mp4";
        const name = `m${i}${ext}`;
        try {
          await download(url, path.join(dir, name));
          localUrl.set(url, `${base}/${name}`);
        } catch (err) {
          if (url === logo) console.warn(`renderCut: logo download failed, skipping: ${err}`);
          else throw err;
        }
      }),
    );

    const local: Timeline = structuredClone(timeline);
    for (const c of local.clips) c.url = localUrl.get(c.url) ?? c.url;
    if (logo && isRemote(logo)) {
      if (localUrl.has(logo)) local.brand.logoUrl = localUrl.get(logo);
      else delete local.brand.logoUrl;
    }
    return await fn(local);
  } finally {
    server.close();
    await rm(dir, { recursive: true, force: true });
  }
}
