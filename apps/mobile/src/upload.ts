import * as FileSystem from "expo-file-system/legacy";
import { api, fixUrl } from "./api";
import { t } from "./i18n";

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
    task = FileSystem.createUploadTask(
      fixUrl(uploadUrl),
      fileUri,
      {
        httpMethod: "PUT",
        uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
        headers: { "content-type": "video/mp4" },
      },
      (e) => {
        if (e.totalBytesExpectedToSend > 0) onProgress(e.totalBytesSent / e.totalBytesExpectedToSend);
      },
    );
    const res = await task.uploadAsync();
    if (cancelled) throw new Error(t.send.cancelled);
    if (!res || res.status < 200 || res.status >= 300) {
      throw new Error(`Upload failed (${res?.status ?? "no response"})`);
    }
    onProgress(1);
    await api.done(submission.id);
    return submission.id;
  })();

  return {
    promise,
    cancel: () => {
      cancelled = true;
      task?.cancelAsync().catch(() => {});
    },
  };
}
