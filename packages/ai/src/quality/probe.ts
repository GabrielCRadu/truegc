import { run } from "./exec";

export type ProbeResult = {
  durationSec: number;
  /** Displayed size: already swapped when the file carries a 90/270 rotation flag. */
  width: number;
  height: number;
  fps: number;
  /** Display rotation in degrees, normalised to 0, 90, 180 or 270. */
  rotation: number;
  hasAudio: boolean;
};

type Stream = {
  codec_type?: string;
  width?: number;
  height?: number;
  avg_frame_rate?: string;
  r_frame_rate?: string;
  duration?: string;
  tags?: { rotate?: string };
  side_data_list?: { rotation?: number }[];
};

function parseFps(rate: string | undefined): number {
  if (!rate) return 0;
  const [n, d] = rate.split("/").map(Number);
  if (!n || !d) return 0;
  return n / d;
}

function normaliseRotation(raw: number): number {
  return ((Math.round(raw) % 360) + 360) % 360;
}

/** ffprobe a clip. Throws with a "probe failed" message if it is not readable media. */
export async function probe(filePath: string): Promise<ProbeResult> {
  const r = await run("ffprobe", ["-v", "error", "-print_format", "json", "-show_format", "-show_streams", filePath]);
  if (r.code !== 0) throw new Error(`ffprobe failed for ${filePath}: ${r.stderr.trim() || `exit ${r.code}`}`);

  let data: { streams?: Stream[]; format?: { duration?: string } };
  try {
    data = JSON.parse(r.stdout);
  } catch {
    throw new Error(`ffprobe failed for ${filePath}: unreadable output`);
  }

  const video = data.streams?.find((s) => s.codec_type === "video");
  if (!video?.width || !video.height) throw new Error(`ffprobe failed for ${filePath}: no video stream`);

  const sideRotation = video.side_data_list?.find((s) => typeof s.rotation === "number")?.rotation;
  const tagRotation = video.tags?.rotate !== undefined ? Number(video.tags.rotate) : undefined;
  const rotation = normaliseRotation(sideRotation ?? tagRotation ?? 0);
  const swap = rotation === 90 || rotation === 270;

  const duration = Number(data.format?.duration ?? video.duration ?? 0);

  return {
    durationSec: Number.isFinite(duration) ? duration : 0,
    width: swap ? video.height : video.width,
    height: swap ? video.width : video.height,
    fps: parseFps(video.avg_frame_rate) || parseFps(video.r_frame_rate),
    rotation,
    hasAudio: data.streams?.some((s) => s.codec_type === "audio") ?? false,
  };
}
