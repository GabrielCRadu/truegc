# Stricter clip judging (done by Dev A in packages/ai, for Dev B)

Implemented from docs/superpowers/plans/2026-12-13-stricter-clip-judging.md.

- Quality gate rejects shaky clips (new `quality/shake.ts`, needs ffmpeg with
  libvidstab) and blur above 14 (was 20).
- Quests with a `phrase` criterion get a blind transcription call; code matches
  the phrase (`speech/match.ts`). The judge's answer is ignored for those.
- The judge has a system instruction, 3 fps video, observes first and judges
  each part of a criterion alone. `passed` is decided in `parse.ts`.
- Score: a missed criterion <= 20, off topic 15, passing 50..100.
  `MIN_CUT_SCORE = 50`: ranking and cuts take nothing below it.
- Contracts (additive): `Quality.shakeScore`, `Analysis.topic`,
  `Analysis.transcript`, `MIN_CUT_SCORE`.
- Every API with the worker on needs `AI_MODE=real` or `WORKER=off`, and the
  latest code.
- Clips scored before this keep their old score until they are processed again.

## Backup model

`GEMINI_MODEL` (default flash) answers first, `GEMINI_FALLBACK_MODEL` (default
flash-lite) when it is out of quota or down; when both are, one more try after
30 s. Model text is now written in Romanian. Check that the two models agree:
`pnpm --filter @truegc/ai compare-models <quest.json> <clip...>`.
