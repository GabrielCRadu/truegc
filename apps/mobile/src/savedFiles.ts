// The recordings still in the app's own memory. The camera writes them to
// cache/Camera and nothing deletes them after sending.
import * as FileSystem from "expo-file-system/legacy";

export type SavedClip = { uri: string; recordedAt: number; size: number };

export async function listSavedClips(): Promise<SavedClip[]> {
  const folder = `${FileSystem.cacheDirectory}Camera/`;
  let names: string[];
  try {
    names = await FileSystem.readDirectoryAsync(folder);
  } catch {
    return []; // nothing was ever filmed
  }
  const clips = await Promise.all(
    names
      .filter((n) => n.endsWith(".mp4"))
      .map(async (name) => {
        const info = await FileSystem.getInfoAsync(folder + name);
        return info.exists && info.size > 0 ? { uri: folder + name, recordedAt: info.modificationTime * 1000, size: info.size } : null;
      }),
  );
  return clips.filter((c): c is SavedClip => c !== null).sort((a, b) => b.recordedAt - a.recordedAt);
}
