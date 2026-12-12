import { measureVideo } from "./video";

/** Fraction (0..1) of the clip that is black. Pass durationSec from probe(). */
export async function measureBlackRatio(filePath: string, durationSec: number): Promise<number> {
  if (!(durationSec > 0)) return 0;
  return (await measureVideo(filePath, durationSec)).blackRatio;
}
