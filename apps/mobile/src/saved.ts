// Which quest a clip kept on the phone was most likely sent to.

type Sent = { submission: { questId: string; createdAt: string } };

const BEFORE_MS = 60_000; // the phone and server clocks differ a little
const AFTER_MS = 10 * 60_000;

/** `recordedAt` is when the file was written; the sending follows it. */
export function suggestQuest(recordedAt: number, videos: Sent[]): string | null {
  const after = videos
    .map((v) => ({ questId: v.submission.questId, at: Date.parse(v.submission.createdAt) }))
    .filter((v) => v.at >= recordedAt - BEFORE_MS && v.at <= recordedAt + AFTER_MS)
    .sort((a, b) => a.at - b.at);
  return after[0]?.questId ?? null;
}
