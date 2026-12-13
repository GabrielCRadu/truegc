import * as FileSystem from "expo-file-system/legacy";
import { api, fixUrl } from "./api";
import { t } from "./i18n";
import { withRetry } from "./retry";

const STALL_MS = 30_000;

export type UploadHandle = { promise: Promise<string>; cancel: () => void };

/**
 * Full send flow: create submission, PUT the mp4 to the signed url with
 * progress, then mark it done. Resolves with the submission id.
 */
export function sendClip(questId: string, attendeeId: string, fileUri: string, onProgress: (p: number) => void): UploadHandle {
  let cancelled = false;
  let task: FileSystem.UploadTask | null = null;

  const promise = (async () => {
    const { submission, uploadUrl } = await api.createSubmission(questId, attendeeId);
    if (cancelled) throw new Error(t.send.cancelled);
    // The same signed address takes the file again, so a dropped upload is retried.
    await withRetry(put.bind(null, uploadUrl), { attempts: 4 });
    onProgress(1);
    await api.done(submission.id);
    return submission.id;
  })();

  async function put(uploadUrl: string) {
    // A cancelled upload must not be repeated: a refusal (400) ends the retries.
    if (cancelled) throw Object.assign(new Error(t.send.cancelled), { status: 400 });
    onProgress(0);
    // Give up when no byte moves for a while.
    let stall: ReturnType<typeof setTimeout> | undefined;
    const watch = () => {
      clearTimeout(stall);
      stall = setTimeout(() => task?.cancelAsync().catch(() => {}), STALL_MS);
    };
    task = FileSystem.createUploadTask(
      fixUrl(uploadUrl),
      fileUri,
      {
        httpMethod: "PUT",
        uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
        headers: { "content-type": "video/mp4" },
      },
      (e) => {
        watch();
        if (e.totalBytesExpectedToSend > 0) onProgress(e.totalBytesSent / e.totalBytesExpectedToSend);
      },
    );
    watch();
    const res = await task.uploadAsync().finally(() => clearTimeout(stall));
    if (cancelled) throw Object.assign(new Error(t.send.cancelled), { status: 400 });
    if (!res || res.status < 200 || res.status >= 300) {
      throw Object.assign(new Error(`Upload failed (${res?.status ?? "no response"})`), { status: res?.status });
    }
  }

  return {
    promise,
    cancel: () => {
      cancelled = true;
      task?.cancelAsync().catch(() => {});
    },
  };
}
