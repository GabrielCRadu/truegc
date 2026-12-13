// Cut exports (design decisions 2026-12-12):
//   GET /cuts/:id/export/raw.zip      the original clips + README with in/out points
//   GET /cuts/:id/export/resolve.zip  FCPXML 1.10 project + clips converted for
//                                     editing (+ music, captions.srt), all in one folder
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
import { ffmpegMedia, type MediaTools } from "./export-media.ts";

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
  durationSec: number; // length of the song itself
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

/** FCPXML 1.10, vertical 1080x1920 at 30 fps; media files sit beside the XML. */
export function buildFcpxml(name: string, clips: ExportClip[], music?: ExportMusic, captions: Caption[] = []): string {
  const assets: string[] = [];
  const spine: string[] = [];
  let offset = 0;
  const clipFrames = clips.map((c) => Math.max(1, frames(c.endSec) - frames(c.startSec)));
  const total = clipFrames.reduce((a, b) => a + b, 0);
  const songFrames = music ? Math.max(1, Math.min(total, Math.floor(music.durationSec * FPS))) : 0;

  /** Titles hanging on the clip under their first frame, in that clip's own time. */
  const titlesOn = (from: number, length: number, clipStart: number) =>
    captions
      .map((c, n) => {
        const start = frames(c.startSec);
        const len = Math.min(total, frames(c.endSec)) - start;
        if (start < from || start >= from + length || len <= 0) return "";
        return (
          `\n        <title ref="rt" lane="1" offset="${t(clipStart + start - from)}" name="caption ${n + 1}" start="0s" duration="${t(len)}">` +
          `<text><text-style ref="ts${n + 1}">${xml(c.text)}</text-style></text>` +
          `<text-style-def id="ts${n + 1}"><text-style font="Helvetica" fontSize="72" fontColor="1 1 1 1" bold="1" alignment="center"/></text-style-def></title>`
        );
      })
      .join("");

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
        ? `\n        <asset-clip ref="rm" lane="-1" offset="${t(start)}" name="music" start="0s" duration="${t(songFrames)}" audioRole="music">` +
          `<adjust-volume amount="${volumeDb(music.volume)}dB"/></asset-clip>`
        : "";
    const anchored = connected + titlesOn(offset, clipFrames[i]!, start);
    spine.push(
      `      <asset-clip ref="${id}" offset="${t(offset)}" name="${xml(`${c.role}: ${c.name}`)}" start="${t(start)}" duration="${t(clipFrames[i]!)}" format="r1" tcFormat="NDF">${anchored}${anchored ? "\n      " : ""}</asset-clip>`,
    );
    offset += clipFrames[i]!;
  });

  if (music) {
    assets.push(
      `    <asset id="rm" name="music" start="0s" duration="${t(songFrames)}" hasAudio="1" audioSources="1" audioChannels="2" audioRate="48000">\n` +
        `      <media-rep kind="original-media" src="${xml(music.file)}"/>\n` +
        `    </asset>`,
    );
  }

  if (captions.length) {
    assets.push('    <effect id="rt" name="Basic Title" uid=".../Titles.localized/Bumper:Opener.localized/Basic Title.localized/Basic Title.moti"/>');
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE fcpxml>
<fcpxml version="1.10">
  <resources>
    <format id="r1" name="FFVideoFormat1080x1920p30" frameDuration="1/${FPS}s" width="1080" height="1920" colorSpace="1-1-1 (Rec. 709)"/>
${assets.join("\n")}
  </resources>
  <library>
    <event name="trUeGC">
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
  media?: MediaTools;
}

export function registerExportRoutes(app: Hono, { store, files, idParam, media = ffmpegMedia }: ExportDeps) {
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
      const fileName = `${String(i + 1).padStart(2, "0")}-${clip.role}-${creator}`;
      return {
        // The Resolve project keeps everything in one folder; raw clips stay as filmed.
        file: resolve ? `${fileName}.mp4` : `clips/${fileName}${extname(s.storagePath) || ".mp4"}`,
        name: `${String(i + 1).padStart(2, "0")} ${clip.role} (${users.get(s.attendeeId) ?? "attendee"})`,
        role: clip.role,
        startSec: clip.startSec,
        endSec: clip.endSec,
        sourceDurationSec: s.analysis?.quality.durationSec ?? clip.endSec,
      };
    });

    // Download every clip (in parallel) to the temp dir.
    const locals = await Promise.all(
      timeline.clips.map(async (clip, i) => {
        const source = subs.get(clip.submissionId)!.storagePath;
        const local = join(dir, `clip-${i}${extname(source) || ".mp4"}`);
        await files.downloadUpload(source, local);
        return local;
      }),
    );

    // Convert one at a time: ffmpeg already uses every core.
    const entries: ZipEntry[] = [];
    for (const [i, clip] of clips.entries()) {
      let path = locals[i]!;
      if (resolve) {
        path = join(dir, `edit-${i}.mp4`);
        const seconds = await media.forEditing(locals[i]!, path);
        clip.sourceDurationSec = seconds;
        clip.endSec = Math.min(clip.endSec, seconds);
        clip.startSec = Math.min(clip.startSec, Math.max(0, clip.endSec - 1 / FPS));
      }
      entries.push({ name: clip.file, path });
    }

    const notes: string[] = [];
    let music: ExportMusic | undefined;
    if (resolve && timeline.music) {
      const ext = extname(new URL(timeline.music.url).pathname) || ".mp3";
      const local = join(dir, `music${ext}`);
      try {
        const res = await fetch(timeline.music.url, { signal: AbortSignal.timeout(60_000) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        await writeFile(local, new Uint8Array(await res.arrayBuffer()));
        music = { file: `music${ext}`, volume: timeline.music.volume, durationSec: await media.duration(local) };
        entries.push({ name: music.file, path: local });
      } catch (e) {
        notes.push(`Music could not be added (${(e as Error).message}): ${timeline.music.url}`);
      }
    }

    const lines = [
      `trUeGC export: ${name}`,
      "",
      ...clips.map((c) => `${c.file}  in ${c.startSec.toFixed(2)}s  out ${c.endSec.toFixed(2)}s  (${c.role})`),
      "",
      ...notes,
    ];
    if (resolve) {
      entries.push({ name: `${name}.fcpxml`, data: new TextEncoder().encode(buildFcpxml(name, clips, music)) });
      if (timeline.captions.length && (timeline.options?.captions ?? true)) {
        entries.push({ name: "captions.srt", data: new TextEncoder().encode(buildSrt(timeline.captions)) });
        // A second timeline to try: the plain one is the file known to import.
        const titled = buildFcpxml(name, clips, music, timeline.captions);
        entries.push({ name: `${name}-with-captions.fcpxml`, data: new TextEncoder().encode(titled) });
      }
      lines.push(
        "DaVinci Resolve: keep all files in one folder. File > Import > Timeline and pick the .fcpxml.",
        "If media shows offline, choose Relink and pick this same folder.",
        "If the timeline is horizontal, set its resolution to 1080x1920.",
      );
    }
    entries.push({ name: "README.txt", data: new TextEncoder().encode(lines.join("\n") + "\n") });
    return entries;
  }
}
