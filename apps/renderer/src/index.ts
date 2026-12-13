// Node side of the renderer. No React imports here: the API imports this
// module, and the heavy Remotion packages are loaded lazily on first render.

import { spawn } from "node:child_process";
import { mkdir, readdir, rename, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Timeline } from "@truegc/contracts";
import { COMPOSITION_ID, FPS } from "./remotion/timing";
import { RenderCancelledError, throwIfCancelled, withLocalMedia } from "./local-media";

export { COMPOSITION_ID, totalFrames, FPS, WIDTH, HEIGHT, CTA_SEC } from "./remotion/timing";
export { RenderCancelledError } from "./local-media";

export type RenderCutOptions = {
  outPath?: string;
  onProgress?: (p: number) => void; // 0..1, Remotion render only
  // Abort to cancel: downloads, Remotion and ffmpeg stop, temp files are
  // removed and renderCut rejects with RenderCancelledError.
  signal?: AbortSignal;
};

// Per delayRender (e.g. a video frame); generous for big phone clips.
const RENDER_TIMEOUT_MS = 120_000;

const entryPoint = fileURLToPath(new URL("./remotion/index.ts", import.meta.url));

// The webpack bundle is built once per process (takes a few seconds).
let bundlePromise: Promise<string> | null = null;

function getBundle(): Promise<string> {
  if (!bundlePromise) {
    bundlePromise = (async () => {
      const { bundle } = await import("@remotion/bundler");
      return bundle({ entryPoint });
    })();
    bundlePromise.catch(() => {
      bundlePromise = null;
    });
  }
  return bundlePromise;
}

// Remotion keeps downloaded copies of the clips in a temp dir per render
// and removes it on success, but not when the render is cancelled or fails.
// Renders run one at a time, so asset dirs that appear during a failed
// render are its own and can be removed.
const REMOTION_ASSETS_DIR = /^remotion-v[\d.]+-assets/;

async function remotionAssetDirs(): Promise<Set<string>> {
  try {
    return new Set((await readdir(os.tmpdir())).filter((n) => REMOTION_ASSETS_DIR.test(n)));
  } catch {
    return new Set();
  }
}

async function removeNewRemotionAssetDirs(before: Set<string>): Promise<void> {
  for (const name of await remotionAssetDirs()) {
    if (before.has(name)) continue;
    await rm(path.join(os.tmpdir(), name), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }).catch(
      () => {},
    );
  }
}

// Resolves like `p`, or rejects with RenderCancelledError once `signal` aborts.
function untilAborted<T>(p: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return p;
  if (signal.aborted) return Promise.reject(new RenderCancelledError());
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new RenderCancelledError());
    signal.addEventListener("abort", onAbort, { once: true });
    p.then(resolve, reject).finally(() => signal.removeEventListener("abort", onAbort));
  });
}

// Optional: use an installed Chrome instead of downloading Chrome Headless Shell.
function browserOptions() {
  const exe = process.env.REMOTION_BROWSER_EXECUTABLE;
  if (!exe) return {};
  return { browserExecutable: exe, chromeMode: "chrome-for-testing" as const };
}

// Runs a command; aborting `signal` kills the child.
function run(cmd: string, args: string[], signal?: AbortSignal): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new RenderCancelledError());
    const child = spawn(cmd, args, { windowsHide: true, signal });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    child.on("error", (err) => reject(signal?.aborted ? new RenderCancelledError() : err));
    child.on("close", (code) => {
      if (signal?.aborted) reject(new RenderCancelledError());
      else if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(`${cmd} exited with ${code}: ${stderr.slice(-2000)}`));
    });
  });
}

async function hasAudio(file: string, signal?: AbortSignal): Promise<boolean> {
  const { stdout } = await run("ffprobe", [
    "-v", "error",
    "-select_streams", "a",
    "-show_entries", "stream=index",
    "-of", "csv=p=0",
    file,
  ], signal);
  return stdout.trim().length > 0;
}

// Single-pass loudnorm to -14 LUFS, video stream copied.
async function normalizeLoudness(input: string, output: string, signal?: AbortSignal): Promise<void> {
  await run("ffmpeg", [
    "-y", "-v", "error",
    "-i", input,
    "-map", "0:v:0", "-map", "0:a:0",
    "-c:v", "copy",
    "-af", "loudnorm=I=-14:TP=-1.5:LRA=11",
    "-c:a", "aac", "-b:a", "192k", "-ar", "48000",
    "-movflags", "+faststart",
    output,
  ], signal);
}

// A dead logo url would make every render tab retry it; drop it up front.
async function logoReachable(url: string, signal?: AbortSignal): Promise<boolean> {
  if (!/^https?:/i.test(url)) return true;
  try {
    const timeout = AbortSignal.timeout(5000);
    const res = await fetch(url, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
    await res.body?.cancel();
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Render a Timeline to a branded 1080x1920 30 fps H.264 mp4 with loudness
 * normalized to -14 LUFS. Returns the absolute path of the mp4.
 * Clip urls must be http(s) urls reachable from this machine.
 * Logo, music, transition sound and brand font are optional: if one cannot
 * be downloaded the render goes on without it (with a warning).
 * If `opts.signal` aborts, rejects with RenderCancelledError and leaves no
 * temp or partial output files behind.
 */
export async function renderCut(
  timeline: Timeline,
  opts: RenderCutOptions = {},
): Promise<string> {
  const { signal } = opts;
  const inputProps = Timeline.parse(timeline);
  throwIfCancelled(signal);
  if (inputProps.brand.logoUrl && !(await logoReachable(inputProps.brand.logoUrl, signal))) {
    throwIfCancelled(signal);
    console.warn(`renderCut: logo not reachable, rendering without it: ${inputProps.brand.logoUrl}`);
    delete inputProps.brand.logoUrl;
  }

  const outPath = path.resolve(
    opts.outPath ??
      path.join(os.tmpdir(), "truegc-renders", `cut-${inputProps.questId}-${Date.now()}.mp4`),
  );
  await mkdir(path.dirname(outPath), { recursive: true });
  const rawPath = outPath.replace(/\.mp4$/i, "") + ".raw.mp4";

  // Bundling is shared by all renders and not cancellable: stop waiting for
  // it on abort (it finishes in the background for the next render).
  const serveUrl = await untilAborted(getBundle(), signal);
  const { selectComposition, renderMedia, makeCancelSignal } = await import("@remotion/renderer");
  const browser = browserOptions();

  const assetDirsBefore = await remotionAssetDirs();
  const remotionCancel = makeCancelSignal();
  const onAbort = () => remotionCancel.cancel();
  signal?.addEventListener("abort", onAbort, { once: true });

  try {
    // Clips are downloaded first and served from localhost (see local-media).
    await withLocalMedia(
      inputProps,
      async (local) => {
        const composition = await selectComposition({
          serveUrl,
          id: COMPOSITION_ID,
          inputProps: local,
          timeoutInMilliseconds: RENDER_TIMEOUT_MS,
          cancelSignal: remotionCancel.cancelSignal,
          ...browser,
        });
        throwIfCancelled(signal);

        await renderMedia({
          composition,
          serveUrl,
          codec: "h264",
          // Tagged limited-range BT.709 plays correctly on phones and QuickTime
          // (the default gives full-range yuvj420p).
          colorSpace: "bt709",
          outputLocation: rawPath,
          inputProps: local,
          overwrite: true,
          onProgress: opts.onProgress ? ({ progress }) => opts.onProgress?.(progress) : undefined,
          timeoutInMilliseconds: RENDER_TIMEOUT_MS,
          cancelSignal: remotionCancel.cancelSignal,
          ...browser,
        });
      },
      signal,
    );
    throwIfCancelled(signal);

    if (await hasAudio(rawPath, signal)) {
      await normalizeLoudness(rawPath, outPath, signal);
      await rm(rawPath, { force: true });
    } else {
      await rm(outPath, { force: true });
      await rename(rawPath, outPath);
    }
    return outPath;
  } catch (err) {
    // No partial files: neither the raw render nor a half-written output.
    await rm(rawPath, { force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {});
    await rm(outPath, { force: true, maxRetries: 5, retryDelay: 200 }).catch(() => {});
    await removeNewRemotionAssetDirs(assetDirsBefore);
    if (signal?.aborted) throw new RenderCancelledError();
    throw err;
  } finally {
    signal?.removeEventListener("abort", onAbort);
  }
}

/** One frame of a timeline as a small jpeg. */
/** `scale` 1 is the full 1080x1920 frame. */
export type Still = (timeline: Timeline, atSec: number, scale?: number) => Promise<Buffer>;

/**
 * Run `fn` with a `still` function for looking at frames while a cut is being
 * edited. The clips and brand media of `base` are downloaded once; later
 * timelines may change trims, looks and layers but keep the same clips.
 */
export async function withStills<T>(
  base: Timeline,
  fn: (still: Still) => Promise<T>,
  opts: { signal?: AbortSignal } = {},
): Promise<T> {
  const parsed = Timeline.parse(base);
  const serveUrl = await untilAborted(getBundle(), opts.signal);
  const { selectComposition, renderStill } = await import("@remotion/renderer");
  const browser = browserOptions();
  return withLocalMedia(
    parsed,
    async (local) => {
      const localClip = new Map(local.clips.map((c) => [c.submissionId, c.url]));
      const still: Still = async (timeline, atSec, scale = 0.33) => {
        const t = Timeline.parse(timeline);
        const inputProps: Timeline = {
          ...t,
          clips: t.clips.map((c) => ({ ...c, url: localClip.get(c.submissionId) ?? c.url })),
          brand: local.brand,
          music: undefined,
          transition: t.transition ? { kind: t.transition.kind } : undefined,
        };
        const shared = { serveUrl, inputProps, timeoutInMilliseconds: RENDER_TIMEOUT_MS, ...browser };
        const composition = await selectComposition({ ...shared, id: COMPOSITION_ID });
        const frame = Math.min(composition.durationInFrames - 1, Math.max(0, Math.round(atSec * FPS)));
        const { buffer } = await renderStill({
          ...shared,
          composition,
          frame,
          imageFormat: "jpeg",
          jpegQuality: scale < 1 ? 70 : 90,
          scale,
          output: null,
        });
        return buffer!;
      };
      return fn(still);
    },
    opts.signal,
  );
}
