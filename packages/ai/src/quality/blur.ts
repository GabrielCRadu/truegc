import { measureVideo } from "./video";

/** Average blur of a clip, higher = blurrier. */
export async function measureBlurScore(filePath: string): Promise<number> {
  return (await measureVideo(filePath, 0)).blurScore;
}
