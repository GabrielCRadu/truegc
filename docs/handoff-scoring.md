# Clip scores: what was wrong and what is left (Dev A -> Dev B)

## Cause 1: stub analyzer on a live database (fixed on Dev A's machine)

Without `AI_MODE=real`, `analyzeClip` in packages/ai returns a random score
(40..100) and random criteria without opening the video. Dev A's API ran like
that, so phone uploads got made-up scores (example: clip 484f6ea9).

- Every API with WORKER on and the shared Supabase needs `AI_MODE=real`,
  otherwise set `WORKER=off` there.
- Suggestion: print a loud warning on start when the stub is active.

## Cause 2: score keeps points when the quest is not done (packages/ai)

`score.ts`: criteria 60 + quality 20 + hook 20. A clip with faces that meets no
criterion still gets about 36.

Please: cap the score at 20 when no criterion passes (quests with criteria).

## Cause 3: lenient matching on bundled criteria (packages/ai)

Quest "Acesta e Hackstage" has one criterion with three conditions (entrance,
people around, sponsor banners). Clip fff1f8fb passed with confidence 1 while
the model's own reason says it shows the venue interior (score 96).

Please add to the criteria rules in `prompt.ts`: a criterion passes only if
every part of its description is visible or audible; a place (for example an
entrance) must be recognisable in frame, being somewhere in the venue is not
enough.

Note: the prompt is part of the cache key, so changing it re-asks Gemini.
