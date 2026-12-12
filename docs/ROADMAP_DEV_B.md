# Dev B roadmap (living document)

Owner: Dev B. Update the checkboxes and the Status line after every sprint.
Source of truth for scope: CLAUDE.md, docs/P1_DEV_B_INTELLIGENCE.md,
docs/P2_DEV_B_WEB.md. This file only adds sequencing and sprint breakdown.

Status: Task 1 and Task 2 DONE (real Gemini behind AI_MODE=real, default stub). Dev B review items fixed (docs/review-2026-12-12.md). Next: Task 4 (questToCriteria), needs ANTHROPIC_API_KEY.
Clock: T+0:00 not yet set (write the real start time here: ____). Upstream docs now use numbered checkpoints instead of T+ times; the times below are only our own pacing.

Environment checked: ffmpeg 8.1.2 with blackdetect, blurdetect, ebur128 and
silencedetect all present, so the sharp/opencv fallback for blur is NOT needed.
node 24, pnpm 9.15.9.

Working rules for speed:
- One sprint = 10-25 min, ends with a commit and a visible proof (a command output).
- Every sprint has a "done when" line. If it is true, move on, do not polish.
- Build against fixtures. Never wait for Dev A.
- Commit + `git pull --rebase` + push after each sprint (small commits on main).
- Over 50% of the time box? Take the fallback, note it in docs/decisions.md.

--- Sprint 0 (code side): found Dev A already pushed scaffold + contracts + ai stubs + DB. Stubs: analyzeClip(file, quest, submissionId), buildTimeline(quest, analyses, brand, clipUrls) - signatures differ from our P1 doc, see docs/decisions.md. pnpm install/typecheck/test all green. Added fixtures/expected.json skeleton.

## Phase 1 - packages/ai (T+0:45 to T+6:30)

### Step 0 - together with Dev A (T+0:00 to T+0:45)
- [x] S0.1 Monorepo scaffold: done by Dev A (pnpm workspace, tsconfig.base, apps/api, packages/ai stubs)
- [x] S0.2 packages/contracts: Zod schemas done by Dev A (Analysis, Criterion, Timeline, Submission, Cut). Additive-only from here
- [x] S0.3 .env.example exists. TODO (user): create .env with GEMINI_API_KEY and ANTHROPIC_API_KEY (needed from Task 2, not for Task 1)
- [~] S0.4 fixtures/expected.json skeleton written (9 clips from fixtures/README.md). TODO (user): film the clips into fixtures/clips/, then fill evalQuest + passCriteria. Until then Task 1 uses synthetic ffmpeg clips
Done when: `pnpm install` works, packages/ai typechecks, expected.json lists every clip. (install, typecheck and 19 tests verified green)

### Task 1 - Quality gate with ffmpeg (T+0:45 to T+1:45, 1h) -> MINI SPRINTS

Output: `checkQuality(filePath): Promise<Analysis["quality"]>` in packages/ai/src/quality/.
Rejects only obvious garbage. Night shots are dark on purpose: be lenient.

| Sprint | Time | What | Done when |
|---|---|---|---|
| 1.1 | 10 min | `run()` helper (spawn ffmpeg/ffprobe, capture stderr, timeout 30s). `probe()` via ffprobe JSON: durationSec, width, height, fps, rotation, hasAudio | `probe(fixture)` prints correct values for 2 clips |
| 1.2 | 15 min | `blackRatio` via blackdetect (parse black_duration / total duration, pix_th 0.10) | good clip ~0, black fixture >0.9 |
| 1.3 | 15 min | `blurScore` via blurdetect (average over frames, sample at 2 fps to stay fast) | blurry fixture clearly separated from sharp one; threshold picked from numbers, not guessed |
| 1.4 | 10 min | `loudnessLufs` via ebur128 (parse integrated I:) + silent-audio detection (no audio stream or LUFS below -60) | loud clip gives plausible LUFS, silent clip flagged |
| 1.5 | 10 min | `checkQuality()` combines all, applies lenient thresholds -> `ok` + `reason`. Run the 5 ffmpeg calls in parallel with Promise.all | each fixture returns the expected ok/reason from expected.json |
| 1.6 | 5 min | Zod-validate output against contracts, tiny `pnpm --filter ai test:quality` script, commit + push, tell Dev A the export is ready | typecheck passes, pushed |

Rejection rules (starting values, tune in 1.5 with real numbers):
- reject if durationSec < 2
- reject if blackRatio > 0.85
- reject if blurScore indicates extreme blur (threshold from fixtures)
- silent audio: NOT a rejection, just a flag in `reason` (festival clips can be music-only)
- rejected clips never reach Gemini (enforced in analyzeClip, Task 2)

Fallbacks:
- A filter output is hard to parse in 1.3/1.4 -> use ffprobe frame sampling or skip the metric for the demo and set it to a neutral value, note in decisions.md.
- Task takes > 1h30 -> ship 1.1, 1.2, 1.5 (duration + black + audio), defer blur.

### Task 2 - Gemini analysis (1h 45) -> MINI SPRINTS

No GEMINI_API_KEY, no real clips yet -> build everything behind an injectable
`GeminiPort` and test with a fake. The real client is the LAST sprint (needs the key).
Output: `analyzeClip(file, quest, submissionId)` in packages/ai/src/analysis/.

| Sprint | Time | What | Done when |
|---|---|---|---|
| 2.1 (done) | 10 min | `computeScore()` pure: criteria 60 (passed share), quality 20 (ok, minus blur/silence penalty), hook 20 (roles.hook). Rejected = 0 | unit tests on edge cases (no criteria, all pass, none pass) |
| 2.2 (done) | 15 min | Zod `GeminiOutput` (safety, criteria, roles, bestSegment, summary) + `toAnalysis()`: passed criteria must carry evidenceSec, clamp segment to duration, drop unknown criterion ids | invalid / partial outputs are rejected or repaired, tested |
| 2.3 (done) | 15 min | `buildPrompt(quest)`: festival-aware safety policy, criteria list, role definitions, evidence rules | prompt snapshot test contains every criterion id and the policy |
| 2.4 (done) | 20 min | `analyzeClip()` orchestration with fake `GeminiPort`: quality gate first (reject = no Gemini call), parse, retry once on invalid JSON, hash cache | tests: rejected clip never calls Gemini; bad JSON retried once; cache hit skips call |
| 2.5 (done) | 25 min | Real `GeminiPort` with @google/genai: Files API upload, wait ACTIVE, generateContent with JSON schema. `pnpm --filter @truegc/ai analyze <clip>` smoke script | NEEDS KEY + a real clip: one clip returns a valid Analysis |
| 2.6 (done) | 10 min | Wire into package index behind `AI_MODE=real` (default stays stub so Dev A tests keep passing); note in decisions.md | api tests still green, real mode works with key |

Fallback: Files API upload slow -> inline base64 for clips under 20 MB.

### Checkpoint T+3:30 with Dev A (15 min max)
- [ ] fixture clip goes upload -> SCORED through the API

### Task 4 - Quest -> criteria (T+3:45, 30 min)
- [ ] 4.1 questToCriteria() Claude call, structured output, Zod validate (20 min)
- [ ] 4.2 try with 3 sample quests (10 min)

### Task 5 - Ranking + timeline (T+4:15, 1h 15)
- [ ] 5.1 rankClips deterministic part: drop rejected + not brandSafe, sort by score (10 min)
- [ ] 5.2 rankClips Claude re-order over top 10 summaries (20 min)
- [ ] 5.3 buildTimeline deterministic fallback FIRST: top = hook, next 2 = content, CTA (15 min)
- [ ] 5.4 buildTimeline Claude version + captions, total 15-30s, Zod validate (30 min)

### Task 6 - Eval and tuning (T+5:30, 1h)
- [x] 6.1 `pnpm eval` over all fixtures vs expected.json, pass/fail per clip (20 min)
- [ ] 6.2 tune prompt and thresholds until demo clips behave (40 min)

### Checkpoint T+6:30 (end of phase 1)
- [ ] `pnpm e2e` passes with real AI (Dev A runs it)
- [ ] eval result written in docs/decisions.md
- [ ] packages/ai frozen (prompt fixes and bugfixes only)

--- Sprint 0 (code side): found Dev A already pushed scaffold + contracts + ai stubs + DB. Stubs: analyzeClip(file, quest, submissionId), buildTimeline(quest, analyses, brand, clipUrls) - signatures differ from our P1 doc, see docs/decisions.md. pnpm install/typecheck/test all green. Added fixtures/expected.json skeleton.

## Phase 2 - apps/web (T+6:30 to T+10:30)

Prep during phase 1 idle time (optional, only if ahead): scaffold Vite + Tailwind in apps/web and an API client typed from contracts.

- [ ] T1 Scaffold + quests (T+6:30, 1h): shell, API client, quest list, create quest (text -> criteria -> save), brand form
- [ ] T2 Submissions + evidence (T+7:30, 1h 30): grid sorted by score, 5s auto-refresh, clip detail with seek to evidenceSec, rejected tab, not-brand-safe badge
- [ ] Checkpoint T+9:00 with Dev A: phone upload appears scored in web
- [ ] T4 Cut builder (T+9:15, 1h): build cut, progress, player, clips used + why, approve + download. Fallback: timeline JSON storyboard while rendering
- [ ] T5 Polish (T+10:15, 15 min): empty/error states, festival header
- [ ] T+10:30 feature freeze, then rehearsal, backup demo video, pitch together

--- Sprint 0 (code side): found Dev A already pushed scaffold + contracts + ai stubs + DB. Stubs: analyzeClip(file, quest, submissionId), buildTimeline(quest, analyses, brand, clipUrls) - signatures differ from our P1 doc, see docs/decisions.md. pnpm install/typecheck/test all green. Added fixtures/expected.json skeleton.

## Log (add one line per finished sprint: time, what, anything surprising)

- Sprint 0 (code side): found Dev A already pushed scaffold + contracts + ai stubs + DB. Stubs: analyzeClip(file, quest, submissionId), buildTimeline(quest, analyses, brand, clipUrls) - signatures differ from our P1 doc, see docs/decisions.md. pnpm install/typecheck/test all green. Added fixtures/expected.json skeleton.
- Sprint 1.1: run() (spawn + timeout) and probe() (ffprobe -> duration, displayed size, fps, rotation, hasAudio) in packages/ai/src/quality/. 8 tests on synthetic clips (src/quality/test-helpers.ts makes clips with ffmpeg lavfi, reuse for 1.2-1.4). Rotation comes from side_data displaymatrix; width/height are already swapped for 90/270.
- Sprint 1.2: measureBlackRatio(file, durationSec) in quality/black.ts via blackdetect (d=0.1, pix_th=0.10). 5 tests: normal ~0, black ~1, dark-grey night shot ~0, half-black ~0.5, zero duration -> 0. Passes duration in from probe() to avoid probing twice.
- Repo sync: Dev A moved the repo to node:test (tsx --test) and dropped vitest. Converted our quality tests to node:test; run with `pnpm --filter @truegc/ai test`. Remote repo is now GabrielCRadu/truegc (push access confirmed).
- Sprint 1.3: measureBlurScore(file) in quality/blur.ts via blurdetect on fps=2 frames, shorter side scaled to 480 so scores compare across resolutions. Higher = blurrier. Synthetic numbers: sharp ~5, sigma4 ~14, sigma15 ~40. Flat colour (no edges) gives nan -> returned as 0. NOTE: reject threshold is NOT set yet; real phone footage may differ, calibrate in 1.5 on fixtures/clips once filmed (start guess: reject above ~35).
- Sprint 1.4: measureLoudness(file, hasAudio) in quality/loudness.ts via ebur128 integrated I:. Returns { loudnessLufs, silent }. Floor -70 (digital silence), silent when <= -60. No audio stream -> silent at -70 without running ffmpeg (contract needs a number). Silence is only a flag, never a rejection. Synthetic: sine 0.8 vol ~ -23.7, 0.02 vol ~ -55.7 (a very quiet clip is NOT silent by this threshold).
- Sprint 1.5: checkQuality(file) -> Quality in quality/check.ts. probe first, then black/blur/loudness in parallel. QUALITY_THRESHOLDS: min 2s, black > 0.85, blur > 35 (guess, recalibrate on real clips). Rejects list every problem in `reason` ("too short", "too dark", "too blurry", joined with "; "). Silence only adds "no sound (flag only)" to reason on an ok clip. Throws if not readable media (Dev A's pipeline turns that into "processing error"). 8 tests, 32 total in packages/ai.
- Sprint 1.6: quality/index.ts, checkQuality + QUALITY_THRESHOLDS exported from @truegc/ai (additive), CLI `pnpm --filter @truegc/ai quality <clips>` prints numbers per clip for calibration, decisions.md note for Dev A (reason text, silent flag, thresholds). Whole-repo typecheck green, ai 32 tests + api 4 tests pass. TASK 1 COMPLETE. Open item: recalibrate blur threshold once real clips exist.
- Sprint 2.1: computeScore in analysis/score.ts (criteria 60 share, quality 20 minus up to 10 for blur 15..35 and 5 for silence, hook 20; gate failed = 0; no criteria = neutral half). 6 tests.
- Sprint 2.2: analysis/parse.ts: GeminiOutput schema (reuses contract Safety/CriterionResult/Roles/Segment), parseGeminiJson (accepts markdown fences, throws 'invalid Gemini output'), toAnalysis repairs model slips: passed without evidence -> not passed, unknown ids dropped, missing ids = 'not assessed', clamps, segment fitted inside clip (min 1s), safety-rejected -> brandSafe false and score 0. 8 tests, 46 total. Next: 2.3 buildPrompt.
- Sprint 2.3: analysis/prompt.ts: buildPrompt(quest) + SAFETY_POLICY (festival norms, rejected vs brandSafe), criteria and title/description passed as quoted JSON data, evidence, roles and bestSegment (3-8 s) rules. 4 tests, 50 total. Next: 2.4 analyzeClip with fake GeminiPort.
- Sprint 2.4: analysis/analyze.ts createAnalyzer({gemini, cache, checkQuality?}); GeminiPort = {model, generate(file, prompt)}; quality gate first (score 0, brandSafe false, no Gemini call); one retry on invalid output; cache keyed on file + prompt + model (memory or file). Not wired into the package index yet (2.6). 8 tests, 58 total. Next: 2.5 real Gemini port.
- Sprint 2.5 + 2.6: analysis/gemini.ts (REST, no SDK; inline up to 14 MB, else Files API + delete; 429 fails fast, 500/503 retried twice), AI_MODE=real switch in index, `pnpm --filter @truegc/ai analyze <clip>`. First real call on IMG_8043.mp4: score 94.
- Review fixes: single ffmpeg pass, NaN blur frames, blur max 20, 60 s cap, abort, lenient parser, fixtures synced.
- Sprint 6.1: `pnpm eval` (src/eval/compare.ts + scripts/eval.ts). 5 clips (2 real, 3 derived from the window clip), 5/5 pass on gemini-flash-lite-latest. One Gemini call timed out (180 s) once and passed on rerun. 6.2 (tuning) waits for clips that stress the prompt (phrase, off-topic with sound).
- Demo push (12:31): apps/web first version (quests, brand, upload, submissions with evidence, cut build/approve/download); questToCriteria uses Gemini with AI_MODE=real. Run: `AI_MODE=real pnpm --filter @truegc/api start` and `pnpm --filter @truegc/web dev`.
