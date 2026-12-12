// Cut exports (design decisions 2026-12-12):
//   GET /cuts/:id/export/raw.zip      the original clips + README with in/out points
//   GET /cuts/:id/export/resolve.zip  FCPXML 1.10 project + clips (+ music, captions.srt)
// for DaVinci Resolve (File > Import > Timeline) or Final Cut Pro.
// Zips are streamed (stored, not compressed: mp4 does not compress).

import { createReadStream } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import type { Hono } from "hono";
import { Zip, ZipPassThrough } from "fflate";
import type { Caption, Cut, Submission, Timeline } from "@truegc/contracts";
import type { Files, Store } from "./ports.ts";
import { conflict, notFound } from "./errors.ts";

export const FPS = 30;

export interface ExportClip {
  file: string; // path inside the zip, e.g. clips/01-hook.mp4
  name: string;
  role: string;
  startSec: number; // in point in the source clip
  endSec: number; // out point in the source clip
  sourceDurationSec: number;
}

export interface ExportMusic {
  file: string;
  volume: number; // 0..1
}

export type ZipEntry = { name: string; data: Uint8Array } | { name: string; path: string };

const frames = (sec: number) => Math.max(0, Math.round(sec * FPS));
const t = (f: number) => (f === 0 ? "0s" : `${f}/${FPS}s`);
const xml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Safe file name: ascii letters, digits, dashes. */
export function exportFileName(s: string): string {
  return (
    s
      .normalize("NFKD")
      .replace(/[^\w-]+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 60) || "cut"
  );
}

/** FCPXML 1.10, vertical 1080x1920 at 30 fps; media paths relative to the zip root. */
export function buildFcpxml(name: string, clips: ExportClip[], music?: ExportMusic): string {
  const assets: string[] = [];
  const spine: string[] = [];
  let offset = 0;
  const clipFrames = clips.map((c) => Math.max(1, frames(c.endSec) - frames(c.startSec)));
  const total = clipFrames.reduce((a, b) => a + b, 0);

  clips.forEach((c, i) => {
    const id = `r${i + 2}`;
    const srcFrames = Math.max(frames(c.sourceDurationSec), frames(c.endSec));
    assets.push(
      `    <asset id="${id}" name="${xml(c.name)}" start="0s" duration="${t(srcFrames)}" hasVideo="1" hasAudio="1" format="r1" audioSources="1" audioChannels="2" audioRate="48000">\n` +
        `      <media-rep kind="original-media" src="${xml(c.file)}"/>\n` +
        `    </asset>`,
    );
    const start = frames(c.startSec);
    // Music rides on the first clip as a connected clip under the spine.
    const connected =
      i === 0 && music
        ? `\n        <asset-clip ref="rm" lane="-1" offset="${t(start)}" name="music" start="0s" duration="${t(total)}" audioRole="music">` +
          `<adjust-volume amount="${volumeDb(music.volume)}dB"/></asset-clip>\n      `
        : "";
    spine.push(
      `      <asset-clip ref="${id}" offset="${t(offset)}" name="${xml(`${c.role}: ${c.name}`)}" start="${t(start)}" duration="${t(clipFrames[i]!)}" format="r1" tcFormat="NDF">${connected}</asset-clip>`,
    );
    offset += clipFrames[i]!;
  });

  if (music) {
    assets.push(
      `    <asset id="rm" name="music" start="0s" duration="${t(total)}" hasAudio="1" audioSources="1" audioChannels="2" audioRate="48000">\n` +
        `      <media-rep kind="original-media" src="${xml(music.file)}"/>\n` +
        `    </asset>`,
    );
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE fcpxml>
<fcpxml version="1.10">
  <resources>
    <format id="r1" name="FFVideoFormat1080x1920p30" frameDuration="1/${FPS}s" width="1080" height="1920" colorSpace="1-1-1 (Rec. 709)"/>
${assets.join("\n")}
  </resources>
  <library>
    <event name="trueGC">
      <project name="${xml(name)}">
        <sequence format="r1" duration="${t(total)}" tcStart="0s" tcFormat="NDF" audioLayout="stereo" audioRate="48k">
          <spine>
${spine.map((s) => `      ${s}`).join("\n")}
          </spine>
        </sequence>
      </project>
    </event>
  </library>
</fcpxml>
`;
}

function volumeDb(v: number): string {
  if (v <= 0) return "-96";
  return (20 * Math.log10(Math.min(1, v))).toFixed(1);
}

/** SubRip captions (Resolve: File > Import > Subtitle). */
export function buildSrt(captions: Caption[]): string {
  const ts = (sec: number) => {
    const ms = Math.max(0, Math.round(sec * 1000));
    const p = (n: number, w = 2) => String(n).padStart(w, "0");
    return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`;
  };
  return captions.map((c, i) => `${i + 1}\n${ts(c.startSec)} --> ${ts(c.endSec)}\n${c.text}\n`).join("\n");
}

/** Streams a stored zip; files are read from disk chunk by chunk. */
export async function* zipChunks(entries: ZipEntry[]): AsyncGenerator<Uint8Array> {
  const out: Uint8Array[] = [];
  let failed: Error | null = null;
  const zip = new Zip((err, chunk) => {
    if (err) failed = err;
    else out.push(chunk);
  });
  function* flush() {
    if (failed) throw failed;
    while (out.length) yield out.shift()!;
  }
  for (const e of entries) {
    const f = new ZipPassThrough(e.name);
    zip.add(f);
    if ("data" in e) {
      f.push(e.data, true);
    } else {
      for await (const chunk of createReadStream(e.path)) {
        f.push(chunk as Uint8Array);
        yield* flush();
      }
      f.push(new Uint8Array(0), true);
    }
    yield* flush();
  }
  zip.end();
  yield* flush();
}

interface ExportDeps {
  store: Store;
  files: Files;
  idParam: (value: string, what: string) => string;
}

export function registerExportRoutes(app: Hono, { store, files, idParam }: ExportDeps) {
  app.get("/cuts/:id/export/:kind", async (c) => {
    const kind = c.req.param("kind");
    if (kind !== "raw.zip" && kind !== "resolve.zip") throw notFound("export (raw.zip or resolve.zip)");
    const cut = await store.getCut(idParam(c.req.param("id"), "cut"));
    if (!cut) throw notFound("cut");
    if (!cut.timeline?.clips.length) throw conflict("this cut has no timeline yet");
    const timeline = cut.timeline;
    const name = exportFileName(await cutName(cut, timeline));

    const dir = await mkdtemp(join(tmpdir(), "truegc-export-"));
    try {
      const entries = await collect(name, timeline, dir, kind === "resolve.zip");
      const body = ReadableStream.from(
        (async function* () {
          try {
            yield* zipChunks(entries);
          } finally {
            await rm(dir, { recursive: true, force: true });
          }
        })(),
      );
      const fileName = `${name}-${kind === "raw.zip" ? "raw-clips" : "resolve"}.zip`;
      return new Response(body, {
        headers: {
          "content-type": "application/zip",
          "content-disposition": `attachment; filename="${fileName}"`,
        },
      });
    } catch (e) {
      await rm(dir, { recursive: true, force: true });
      throw e;
    }
  });

  async function cutName(cut: Cut, timeline: Timeline): Promise<string> {
    if (cut.campaignId) {
      const campaign = await store.getCampaign(cut.campaignId);
      if (campaign) return campaign.name;
    }
    return (await store.getQuest(timeline.questId))?.title ?? "cut";
  }

  async function collect(name: string, timeline: Timeline, dir: string, resolve: boolean): Promise<ZipEntry[]> {
    const subs = new Map<string, Submission>();
    for (const clip of timeline.clips) {
      const s = await store.getSubmission(clip.submissionId);
      if (!s) throw conflict(`clip ${clip.submissionId} no longer exists`);
      subs.set(s.id, s);
    }
    const users = new Map((await store.listUsers()).map((u) => [u.id, u.name]));

    const clips: ExportClip[] = timeline.clips.map((clip, i) => {
      const s = subs.get(clip.submissionId)!;
      const creator = exportFileName(users.get(s.attendeeId) ?? "attendee");
      const ext = extname(s.storagePath) || ".mp4";
      return {
        file: `clips/${String(i + 1).padStart(2, "0")}-${clip.role}-${creator}${ext}`,
        name: `${String(i + 1).padStart(2, "0")} ${clip.role} (${users.get(s.attendeeId) ?? "attendee"})`,
        role: clip.role,
        startSec: clip.startSec,
        endSec: clip.endSec,
        sourceDurationSec: s.analysis?.quality.durationSec ?? clip.endSec,
      };
    });

    // Download every clip (in parallel) to the temp dir.
    const entries: ZipEntry[] = [];
    await Promise.all(
      timeline.clips.map(async (clip, i) => {
        const local = join(dir, `clip-${i}`);
        await files.downloadUpload(subs.get(clip.submissionId)!.storagePath, local);
        entries[i] = { name: clips[i]!.file, path: local };
      }),
    );

    const notes: string[] = [];
    let music: ExportMusic | undefined;
    if (resolve && timeline.music) {
      const ext = extname(new URL(timeline.music.url).pathname) || ".mp3";
      const local = join(dir, `music${ext}`);
      try {
        const res = await fetch(timeline.music.url, { signal: AbortSignal.timeout(60_000) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        await writeFile(local, new Uint8Array(await res.arrayBuffer()));
        music = { file: `music/music${ext}`, volume: timeline.music.volume };
        entries.push({ name: music.file, path: local });
      } catch (e) {
        notes.push(`Music could not be downloaded (${(e as Error).message}): ${timeline.music.url}`);
      }
    }

    const lines = [
      `trueGC export: ${name}`,
      "",
      ...clips.map((c) => `${c.file}  in ${c.startSec.toFixed(2)}s  out ${c.endSec.toFixed(2)}s  (${c.role})`),
      "",
      ...notes,
    ];
    if (resolve) {
      entries.push({ name: `${name}.fcpxml`, data: new TextEncoder().encode(buildFcpxml(name, clips, music)) });
      if (timeline.captions.length && (timeline.options?.captions ?? true)) {
        entries.push({ name: "captions.srt", data: new TextEncoder().encode(buildSrt(timeline.captions)) });
      }
      lines.push(
        "DaVinci Resolve: unzip, then File > Import > Timeline and pick the .fcpxml.",
        "If media shows offline, relink to the clips folder. Captions: File > Import > Subtitle > captions.srt.",
      );
    }
    entries.push({ name: "README.txt", data: new TextEncoder().encode(lines.join("\n") + "\n") });
    return entries;
  }
}
