// Who holds a place in a quest. A sign-up takes one; a refused clip gives it
// back (docs/decisions.md). Kept on the phone until the API has sign-ups.

type Clip = { questId: string; state: string; createdAt: string };

/** `joins` is quest id -> when this person signed up. */
export function signedUp(joins: Record<string, number>, clips: Clip[]): Set<string> {
  const held = new Set(clips.filter((c) => c.state !== "REJECTED").map((c) => c.questId));
  for (const [questId, at] of Object.entries(joins)) {
    // Only a refusal that came after this sign-up gives the place back.
    const refused = clips.some((c) => c.questId === questId && c.state === "REJECTED" && Date.parse(c.createdAt) >= at);
    if (!refused) held.add(questId);
  }
  return held;
}
