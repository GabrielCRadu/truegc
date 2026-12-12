// Node side of the renderer. No React imports here: the API imports this
// module, and the heavy Remotion packages are loaded lazily on first render.

import { spawn } from "node:child_process";
import { mkdir, rename, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Timeline } from "@truegc/contracts";
import { COMPOSITION_ID } from "./remotion/timing";
import { withLocalMedia } from "./local-media";

export { COMPOSITION_ID, totalFrames, FPS, WIDTH, HEIGHT, CTA_SEC } from "./remotion/timing";

export type RenderCutOptions = {
  outPath?: string;
  onProgress?: (progress: number) => void; // 0..1, Remotion render only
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

// Optional: use an installed Chrome instead of downloading Chrome Headless Shell.
function browserOptions() {
  const exe = process.env.REMOTION_BROWSER_EXECUTABLE;
  if (!exe) return {};
  return { browserExecutable: exe, chromeMode: "chrome-for-testing" as const };
}

function run(cmd: string, args: string[]): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { windowsHide: true });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(`${cmd} exited with ${code}: ${stderr.slice(-2000)}`));
    });
  });
}

async function hasAudio(file: string): Promise<boolean> {
  const { stdout } = await run("ffprobe", [
    "-v", "error",
    "-select_streams", "a",
    "-show_entries", "stream=index",
    "-of", "csv=p=0",
    file,
  ]);
  return stdout.trim().length > 0;
}

// Single-pass loudnorm to -14 LUFS, video stream copied.
async function normalizeLoudness(input: string, output: string): Promise<void> {
  await run("ffmpeg", [
    "-y", "-v", "error",
    "-i", input,
    "-map", "0:v:0", "-map", "0:a:0",
    "-c:v", "copy",
    "-af", "loudnorm=I=-14:TP=-1.5:LRA=11",
    "-c:a", "aac", "-b:a", "192k", "-ar", "48000",
    "-movflags", "+faststart",
    output,
  ]);
}

// A dead logo url would make every render tab retry it; drop it up front.
async function logoReachable(url: string): Promise<boolean> {
  if (!/^https?:/i.test(url)) return true;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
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
 */
export async function renderCut(timeline: Timeline, opts: RenderCutOptions = {}): Promise<string> {
  const inputProps = Timeline.parse(timeline);
  if (inputProps.brand.logoUrl && !(await logoReachable(inputProps.brand.logoUrl))) {
    console.warn(`renderCut: logo not reachable, rendering without it: ${inputProps.brand.logoUrl}`);
    delete inputProps.brand.logoUrl;
  }

  const outPath = path.resolve(
    opts.outPath ??
      path.join(os.tmpdir(), "truegc-renders", `cut-${inputProps.questId}-${Date.now()}.mp4`),
  );
  await mkdir(path.dirname(outPath), { recursive: true });
  const rawPath = outPath.replace(/\.mp4$/i, "") + ".raw.mp4";

  const serveUrl = await getBundle();
  const { selectComposition, renderMedia } = await import("@remotion/renderer");
  const browser = browserOptions();

  // Clips are downloaded first and served from localhost (see local-media).
  await withLocalMedia(inputProps, async (local) => {
    const composition = await selectComposition({
      serveUrl,
      id: COMPOSITION_ID,
      inputProps: local,
      timeoutInMilliseconds: RENDER_TIMEOUT_MS,
      ...browser,
    });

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
      ...browser,
    });
  });

  try {
    if (await hasAudio(rawPath)) {
      await normalizeLoudness(rawPath, outPath);
      await rm(rawPath, { force: true });
    } else {
      await rm(outPath, { force: true });
      await rename(rawPath, outPath);
    }
  } catch (err) {
    await rm(rawPath, { force: true });
    throw err;
  }
  return outPath;
}
