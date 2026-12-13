// Render a sample cut from local clips and print the output path.
//
//   pnpm --filter @truegc/renderer render:sample
//   pnpm --filter @truegc/renderer render:sample -- --clips DIR [--out FILE]
//   ... -- --edge             edge cases: 0.1 s and 0.5 s segments, endSec past
//                             the clip end, overlapping captions, logo url
//                             without extension
//   ... -- --cancel-after 5   abort the render after 5 s (must reject fast)
//   ... -- --campaign         campaign cut: 4 parts, song, slide transition
//                             with a whoosh sound, custom brand font, end card
//   ... -- --single           single template: one clip, song, brand font,
//                             no corner logo, no end card
//   ... -- --transition zoom  with --campaign: cut, fade, slide (default) or zoom
//   ... -- --font FILE        font file for --campaign / --single (default:
//                             C:/Windows/Fonts/comicbd.ttf when it exists)
//
// DIR must hold at least one .mp4. Without --clips, three synthetic clips
// are generated with ffmpeg into the temp dir, and so are a 20 s song (mp3)
// and a 0.3 s whoosh (wav). Clips, logo, song, sound and font are served by
// a tiny local http server because Remotion needs http(s) urls.

import { spawnSync } from "node:child_process";
import { createReadStream, existsSync, mkdirSync, readdirSync, statSync } from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import type { Timeline } from "@truegc/contracts";
import { renderCut } from "../src/index";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">
<circle cx="100" cy="100" r="92" fill="#ffcc00" stroke="#ffffff" stroke-width="10"/>
<path d="M60 70h80v18h-31v62H91V88H60z" fill="#111111"/>
</svg>`;

function ensureClips(): string {
  const given = arg("--clips");
  if (given) return path.resolve(given);
  const dir = path.join(os.tmpdir(), "truegc-sample-clips");
  mkdirSync(dir, { recursive: true });
  const sources = ["testsrc2", "smptebars", "rgbtestsrc"];
  sources.forEach((src, i) => {
    const file = path.join(dir, `synthetic-${i + 1}.mp4`);
    if (existsSync(file)) return;
    const r = spawnSync(
      "ffmpeg",
      [
        "-y", "-v", "error",
        "-f", "lavfi", "-i", `${src}=size=720x1280:rate=30:duration=6`,
        "-f", "lavfi", "-i", `sine=frequency=${330 + i * 110}:duration=6`,
        "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest",
        file,
      ],
      { stdio: "inherit" },
    );
    if (r.status !== 0) throw new Error(`ffmpeg failed to generate ${file}`);
  });
  return dir;
}

function ffmpeg(args: string[], file: string) {
  const r = spawnSync("ffmpeg", ["-y", "-v", "error", ...args, file], { stdio: "inherit" });
  if (r.status !== 0) throw new Error(`ffmpeg failed to generate ${file}`);
}

// A 20 s song (three sines with a tremolo) and a 0.3 s pink noise whoosh.
function ensureAudio(): { song: string; whoosh: string } {
  const dir = path.join(os.tmpdir(), "truegc-sample-media");
  mkdirSync(dir, { recursive: true });
  const song = path.join(dir, "song.mp3");
  const whoosh = path.join(dir, "whoosh.wav");
  if (!existsSync(song)) {
    ffmpeg(
      [
        "-f", "lavfi", "-i", "sine=frequency=220:duration=20",
        "-f", "lavfi", "-i", "sine=frequency=277:duration=20",
        "-f", "lavfi", "-i", "sine=frequency=330:duration=20",
        "-filter_complex", "amix=inputs=3,tremolo=f=2:d=0.6,volume=2",
        "-c:a", "libmp3lame", "-b:a", "128k",
      ],
      song,
    );
  }
  if (!existsSync(whoosh)) {
    ffmpeg(
      [
        "-f", "lavfi",
        "-i", "anoisesrc=color=pink:duration=0.3:amplitude=0.9,afade=t=in:d=0.08,afade=t=out:st=0.08:d=0.22",
        "-c:a", "pcm_s16le",
      ],
      whoosh,
    );
  }
  return { song, whoosh };
}

const SAMPLE_TYPES: Record<string, string> = {
  ".mp4": "video/mp4",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

// Serves the clips in `dir` by name, plus `extra` (served name -> file).
function startServer(dir: string, host: string, extra: Record<string, string> = {}): Promise<http.Server> {
  const server = http.createServer((req, res) => {
    const name = decodeURIComponent((req.url ?? "/").split("?")[0]!.slice(1));
    if (name === "logo.svg" || name === "logo") {
      res.writeHead(200, { "Content-Type": "image/svg+xml", "Access-Control-Allow-Origin": "*" });
      res.end(LOGO_SVG);
      return;
    }
    const file = extra[name] ?? path.join(dir, path.basename(name));
    if (!name || !existsSync(file)) {
      res.writeHead(404).end();
      return;
    }
    const size = statSync(file).size;
    const headers = {
      "Content-Type": SAMPLE_TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream",
      "Accept-Ranges": "bytes",
      "Access-Control-Allow-Origin": "*",
    };
    const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range ?? "");
    if (m) {
      const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
      const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
      if (start >= size || start > end) {
        res.writeHead(416, { "Content-Range": `bytes */${size}` }).end();
        return;
      }
      res.writeHead(206, {
        ...headers,
        "Content-Range": `bytes ${start}-${end}/${size}`,
        "Content-Length": end - start + 1,
      });
      createReadStream(file, { start, end }).pipe(res);
      return;
    }
    res.writeHead(200, { ...headers, "Content-Length": size });
    createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(0, host, () => resolve(server)));
}

async function main() {
  const dir = ensureClips();
  const files = readdirSync(dir).filter((f) => f.toLowerCase().endsWith(".mp4")).sort();
  if (files.length === 0) throw new Error(`no .mp4 files in ${dir}`);

  const edge = process.argv.includes("--edge");
  const campaign = process.argv.includes("--campaign");
  const single = process.argv.includes("--single");
  const withAssets = campaign || single;
  const audio = withAssets ? ensureAudio() : null;
  const defaultFont = "C:/Windows/Fonts/comicbd.ttf";
  const fontFile = arg("--font") ?? (existsSync(defaultFont) ? defaultFont : undefined);
  const extra: Record<string, string> = {};
  if (audio) Object.assign(extra, { "song.mp3": audio.song, "whoosh.wav": audio.whoosh });
  if (withAssets && fontFile) extra[`brand${path.extname(fontFile).toLowerCase()}`] = fontFile;
  const fontName = Object.keys(extra).find((n) => n.startsWith("brand."));

  // In edge and campaign mode the server is on 127.0.0.2, which the renderer
  // treats as remote, so the download path (retries, content-type ext) runs
  // too. Single mode uses 127.0.0.1: media is read in place.
  const host = edge || campaign ? "127.0.0.2" : "127.0.0.1";
  const server = await startServer(dir, host, extra);
  const base = `http://${host}:${(server.address() as AddressInfo).port}`;

  const segments: Array<[number, number, "hook" | "content" | "cta"]> = edge
    ? [
        [0.5, 3.5, "hook"],
        [1, 1.1, "content"], // 3 frames
        [2, 2.5, "content"], // 15 frames
        [4, 9, "cta"], // past the end of a 6 s clip
      ]
    : campaign
      ? [
          [0.5, 3.5, "hook"],
          [1, 4, "content"],
          [0, 3, "content"],
          [2, 5, "cta"],
        ]
      : single
        ? [[0.5, 5.5, "content"]]
        : [
            [0.5, 3.5, "hook"],
            [1, 5, "content"],
            [2, 5, "cta"],
          ];
  const clips = segments.map(([startSec, endSec, role], i) => {
    const f = files[i % files.length]!;
    return { submissionId: `sample-${i + 1}`, url: `${base}/${encodeURIComponent(f)}`, startSec, endSec, role };
  });

  const timeline: Timeline = {
    questId: "sample",
    template: single ? "single" : "hook-content-cta",
    clips,
    captions: edge
      ? [
          { text: "Main stage, 9 PM", startSec: 0.2, endSec: 3 },
          { text: "Overlaps the first", startSec: 2, endSec: 4.5 },
          { text: "Runs over the CTA", startSec: 4, endSec: 20 },
        ]
      : single
        ? [{ text: "One take, main stage", startSec: 0.3, endSec: 4.5 }]
        : [
            { text: "Main stage, 9 PM", startSec: 0.2, endSec: 3 },
            { text: "Show us your best dance move", startSec: 3.2, endSec: 7 },
            { text: "Tag your crew", startSec: 7.2, endSec: 10 },
          ],
    brand: {
      logoUrl: edge ? `${base}/logo` : `${base}/logo.svg`,
      primaryColor: "#111111",
      accentColor: "#ffcc00",
      // A family that is not installed: text only shows the font if the
      // file at fontUrl was loaded.
      font: withAssets && fontName ? "Festival Display" : "Inter",
      ...(withAssets && fontName ? { fontUrl: `${base}/${fontName}` } : {}),
      // Edge: a font that 404s must be skipped, not fail the render.
      ...(edge ? { fontUrl: `${base}/missing.woff2` } : {}),
      ctaText: "Join the quest at trUeGC",
    },
  };
  if (withAssets) timeline.music = { url: `${base}/song.mp3`, volume: 0.6 };
  if (edge) timeline.music = { url: `${base}/missing.mp3`, volume: 0.6 }; // 404: dropped
  if (campaign) {
    const kind = (arg("--transition") ?? "slide") as "cut" | "fade" | "slide" | "zoom";
    timeline.transition = { kind, soundUrl: `${base}/whoosh.wav` };
  }
  if (single) timeline.options = { logoOverlay: false, captions: true, endCard: false, clipAudio: true };

  const t0 = Date.now();
  let lastPct = -10;
  const cancelAfter = arg("--cancel-after");
  const ctl = new AbortController();
  const timer = cancelAfter
    ? setTimeout(() => {
        console.error(`aborting after ${cancelAfter} s`);
        ctl.abort();
      }, Number(cancelAfter) * 1000)
    : undefined;
  try {
    const out = await renderCut(timeline, {
      outPath: arg("--out"),
      signal: ctl.signal,
      onProgress: (p) => {
        const pct = Math.floor(p * 100);
        if (pct >= lastPct + 10) {
          lastPct = pct;
          console.error(`render ${pct}%`);
        }
      },
    });
    console.error(`done in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
    console.log(out);
  } catch (err) {
    if (ctl.signal.aborted) console.error(`rejected ${((Date.now() - t0) / 1000).toFixed(1)} s after start`);
    throw err;
  } finally {
    clearTimeout(timer);
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
