// Did the attendee really say it? Decided by code on a blind transcript.
import type { Criterion, Quest } from "@truegc/contracts";

export type Transcript = { segments: { startSec: number; text: string }[] };

const words = (text: string) =>
  text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/** Equal, or one letter off for words of 4 letters or more (a mishearing). */
function same(a: string, b: string): boolean {
  if (a === b) return true;
  if (b.length < 4 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return [a.slice(i + 1) === b.slice(i + 1), a.slice(i) === b.slice(i + 1), a.slice(i + 1) === b.slice(i)].some(Boolean);
}

/** Every word of the phrase, in order, with at most one filler word between two. */
export function findPhrase(transcript: Transcript, phrase: string): { startSec: number } | null {
  const want = words(phrase);
  const said = transcript.segments.flatMap((s) => words(s.text).map((word) => ({ word, startSec: s.startSec })));
  if (want.length === 0) return null;
  for (let start = 0; start < said.length; start++) {
    let at = start;
    let found = same(said[at]!.word, want[0]!);
    for (let w = 1; found && w < want.length; w++) {
      const next = [at + 1, at + 2].find((i) => said[i] && same(said[i]!.word, want[w]!));
      found = next !== undefined;
      at = next ?? at;
    }
    if (found) return { startSec: said[start]!.startSec };
  }
  return null;
}

/** The words a phrase criterion asks for: quoted in the description, else the quest field. */
export function expectedPhrase(quest: Quest, criterion: Criterion): string | null {
  return /["\u201C\u201E\u00AB](.+?)["\u201D\u201C\u00BB]/.exec(criterion.description)?.[1] ?? quest.said?.trim() ?? null;
}
