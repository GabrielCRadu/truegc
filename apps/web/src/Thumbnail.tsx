import type { Cut } from "@truegc/contracts";
import { api } from "./api";
import { ErrorText, FileButton, useAction } from "./ui";

/** Without a thumbnail the player shows the frame at one second. */
export const videoSrc = (cut: Cut) => (cut.timeline?.thumbnail ? cut.videoUrl! : `${cut.videoUrl}#t=1`);

export function Thumbnail({ cut, onChange }: { cut: Cut; onChange: () => void }) {
  const { busy, error, run } = useAction();
  const picture = cut.timeline?.thumbnail;
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-center gap-3">
        {picture && (
          <a href={picture.url} target="_blank" rel="noreferrer">
            <img src={picture.url} alt="Thumbnail" className="border-line h-24 w-14 rounded-lg border object-cover" />
          </a>
        )}
        <div className="flex flex-col gap-2">
          <FileButton
            ghost
            disabled={busy}
            accept="image/png,image/jpeg,image/webp"
            label="Upload thumbnail"
            onPick={(f) => void run(async () => (await api.thumbnail(cut.id, await api.uploadFile("cover", f)), onChange()))}
          />
          <button className="btn-ghost" disabled={busy} onClick={() => void run(async () => (await api.thumbnail(cut.id), onChange()))}>
            {busy ? "Working..." : "Suggest with AI"}
          </button>
        </div>
      </div>
      <ErrorText>{error}</ErrorText>
    </section>
  );
}
