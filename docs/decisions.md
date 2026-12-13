# Decisions

Format: what we decided - why - what it costs if wrong.

## Interfaces (packages/ai, packages/contracts)

- `analyzeClip(filePath, quest, submissionId)` takes a third argument.
  Analysis contains submissionId, so the function needs it to return a
  complete object.
- `buildTimeline(quest, analyses, brand, clipUrls)` takes a fourth argument,
  a map submissionId -> playable url. Timeline clips need a url and Analysis
  has none.
- `CriterionResult.evidenceSec` is `number | null`: null when the criterion
  did not pass. Passed criteria must give a number.
- Cut status: RENDERING -> READY -> APPROVED, or FAILED.
- Packages are consumed as TypeScript source (no build step); the API runs
  with tsx.

## Database and storage (Dev A)

- Schema lives in Supabase migrations under `apps/api/supabase/migrations/`.
  The Supabase GitHub integration (working directory `apps/api`, "Deploy to
  production" on) applies new migrations on push to main. One path to
  production keeps the migration history correct. Manual fallback:
  `npx supabase db push --workdir apps/api --remote "<session pooler url>"`
  (SUPABASE_DB_URL in .env, never committed).
- Migrations use `if not exists` / `on conflict do nothing` so re-running
  is safe.
- Storage buckets are created in a migration, not in config: one source of
  truth. The integration does not deploy config or seed files to
  production; demo data comes from a seed script that also uploads clips.
- A `users` table (organiser / attendee) holds seeded demo users instead of
  Supabase Auth. Brand table is `brands`, one row per quest.
- RLS on with no policies: only the API (service role) touches data. Web and
  mobile never talk to Supabase directly. Cost if wrong: add policies later.
- `uploads` bucket is private (signed urls); `renders` and `brand` are
  public so the web app and the renderer can use plain urls.
- Supabase free plan caps one upload at 50 MB. A 30s 1080p phone clip can
  exceed that: the mobile app records at a lower bitrate, or the project
  needs a paid plan.
- Seed ids are fixed so re-running the seed is safe and clients can use the
  demo users.

## API (Dev A)

- Routes depend on small interfaces (store, files, ai, jobs, renderer):
  Supabase in production, in-memory for tests and for running without keys.
- `x-organiser-id` header is optional and defaults to the seeded organiser.
- `POST /quests/:id/cuts` answers 202 at once; rank + timeline + render run
  in the background. Clients poll `GET /cuts/:id`.
- Upload flow: `POST /submissions` returns a signed upload url -> client PUTs
  the file -> `POST /submissions/:id/done` -> poll until SCORED / REJECTED.

## Job runner (Dev A)

- In-memory queue, 2 jobs in parallel, timeout per clip.
- Quality not ok -> REJECTED (quality reason); safety rejected -> REJECTED
  (safety reason); otherwise SCORED. The analysis is saved in both cases so
  the web app can show why. brandSafe false stays SCORED.
- Any error or timeout -> REJECTED "processing error".
- On API start, submissions left in PROCESSING are processed again.

## Renderer (Dev A)

- Remotion renders 1080x1920 30 fps H.264; ffmpeg then normalizes loudness
  to -14 LUFS (single-pass loudnorm, video stream copied).
- One render at a time (CPU heavy). Output uploaded to the `renders` bucket.
- Remotion downloads Chrome Headless Shell (131 MB) on first render. On a
  slow network, point it at the installed Chrome instead.

## Seed and migrations (Dev A)

- Seed inserts fixture clips as PROCESSING, so the API scores them on its
  next start. `seed -- --reset` sends seeded clips back to PROCESSING;
  `seed -- --clips DIR` seeds from another folder.
- Quest criteria in the seed are fixed (no AI call), so seeding needs only
  Supabase keys.
- `pnpm --filter @truegc/api db:test` runs all migrations against the live
  DB in one transaction and rolls back. Run it before pushing a migration.
- The Supabase integration only deployed once "Deploy to production" was on
  and a later push touched `apps/api/supabase/`.

## API implementation notes (Dev A)

- `pnpm --filter @truegc/api test` runs the whole flow (quest -> upload ->
  scored -> cut -> approve, rejections, timeouts) in memory with a fake
  renderer. Without SUPABASE_* keys (or with STORE=memory) the API runs on
  an in-memory store and serves files from disk at /local-files/...
- A clip that timed out stays REJECTED even if the AI call finishes later.
- On start, cuts left in RENDERING are rendered again (same as clips).
- Supabase Storage was slow from the dev machine on 2026-12-12 (about
  10-20 KB/s up and down, even with curl). A 30 MB phone clip would take
  minutes. Check the network before the demo; record at a low bitrate.
- Chrome Headless Shell download fails on the dev machine (remotion.media
  not resolvable): set REMOTION_BROWSER_EXECUTABLE to the installed Chrome.
- Render speed on the dev laptop: about 5-6 s per second of output, so a
  30 s cut takes 2.5-3 min. Output is BT.709 tv-range H.264 so phones play
  it correctly.
- The renderer downloads all clips first and serves them from localhost
  during the render; Remotion reading clips straight from Supabase timed
  out on the slow network. All Supabase calls retry network errors.
- `pnpm e2e` (stubbed AI, 3 synthetic clips): about 3 min end to end, most
  of it the render. Output 1080x1920, 30 fps, h264 + aac.

## Task 1 - quality gate (Dev B)

- `checkQuality(filePath): Promise<Quality>` is exported from `@truegc/ai`
  (additive; the four stub functions are unchanged). It throws if the file is
  not readable media, so a corrupt upload becomes "processing error" in the
  job runner. Rejection reasons are plain text ("too short", "too dark",
  "too blurry"), joined with "; " when there are several.
- Thresholds (`QUALITY_THRESHOLDS`): min 2 s, black ratio above 0.85, blur
  score above 35. Lenient on purpose. The blur value is a guess from
  synthetic clips and gets recalibrated on the real fixture clips.
- Silent or muted clips are NOT rejected. An ok clip with no sound gets
  `reason: "no sound (flag only)"`; the contract has no separate field. If the
  UI should show it as a badge we add an optional `silent` field to Quality.
- Tests generate their own clips with ffmpeg (no fixtures needed):
  `pnpm --filter @truegc/ai test`. To see numbers on real clips:
  `pnpm --filter @truegc/ai quality ../../fixtures/clips/*.mp4`.

## Review fixes 2026-12-12 (Dev A)

The full review was in docs/review-2026-12-12.md (removed, see git history).
- One worker against the shared DB: the API polls for PROCESSING clips and
  RENDERING cuts every WORKER_POLL_SEC (default 5). Other machines run
  `WORKER=off`; their `/done` and `POST /cuts` only write status and the
  worker machine picks the work up. Cost if wrong: two workers double AI
  calls and renders.
- Timeouts abort the job (AbortSignal to download, analyzeClip, renderCut)
  and hold the queue slot until it stops (max 30 s grace). Results are
  only written while the item is still PROCESSING / RENDERING, so a late
  job never overwrites FAILED or REJECTED. Defaults raised for the slow
  network: CLIP_TIMEOUT_SEC 600, RENDER_TIMEOUT_SEC 1200.
- `analyzeClip` gets an optional 4th argument `{ signal }` (additive).
- `/done` answers 409 when the file is not in storage yet (client retries
  the PUT), instead of a permanent "processing error".
- Non-uuid ids are 404; `x-organiser-id` must be a seeded organiser (400).
  Note: zod 4 `z.uuid()` is strict RFC and rejects our seed ids
  (`00000000-...-0001`); use `z.guid()`.
- `POST /quests/:id/cuts` returns the running cut instead of queueing a
  second render.
- Supabase fetch: per-request timeout (30 s db, 10 min storage); network
  errors retried except db inserts. Render upload retried 3 times; on
  failure the mp4 is kept and its path is in the cut error.
- MCP: `build_cut` no longer waits by default (clients time out at 60 s);
  it returns the cut id and Claude polls `get_cut`. New `approve_cut` tool.
  PUBLIC_API_BASE_URL sets the base of links shown to users.
- Clips are 1080p 30 fps (decided). Mobile caps bitrate at ~8 Mbps so 30 s
  stays under the 50 MB free-plan upload cap.

## Task 2 - real analysis (Dev B)

- `AI_MODE=real` turns on ffmpeg + Gemini in `analyzeClip`; anything else is
  the stub (safe default: no quota spent, API tests unchanged). The processing
  machine sets it in `.env`.
- `GEMINI_MODEL` default `gemini-flash-lite-latest`; use Flash for the demo.
- Gemini is called over REST, no SDK. Clips over 14 MB go through the Files
  API and are deleted afterwards. 429 fails as "gemini quota exceeded" with no
  retry; 500/503 are retried twice.
- Model answers are cached in `packages/ai/.cache` (not committed).
- Quality gate: clips over 60 s are rejected; blur limit is now 20 (measured on
  1080x1920 footage).
- Eval 2026-12-12: 5/5 fixture clips pass (`pnpm eval`, Flash-Lite). Small
  set: it says nothing yet about phrase detection or unsafe content.

## Task 4 and 5 - criteria and ranking (Dev B)

- `questToCriteria` and `rankClips` use Gemini, not Claude: no
  ANTHROPIC_API_KEY. Cost if wrong: swap the one call in each.
- Ranking sends text only (summaries, scores, passed criteria) for the top 10
  eligible clips. The order is the order in the video: opening first. Any
  failure falls back to score order.
- `buildTimeline` is still deterministic.

## Campaigns (design decisions 2026-12-12, Dev A)

Source: `trUeGC design decisions.md` (repo root). Overrides the "later" list in
CLAUDE.md for: music bed, FCPXML export, phone feed.

- Campaign = single (one quest, one chosen clip with overlays + song) or
  multi (hook / content... / cta quests, one clip each). Stages
  DRAFT -> FILMING (publish) -> READY (a cut is approved).
- Quest fields visible / said / vibe become criteria directly (no AI call);
  `avoid` goes into the description the analysis sees.
- Draft quests take no uploads (409). Published quests cannot be edited.
- Campaign cut: POST gives a DRAFT timeline (best scored clip per part),
  organiser swaps parts, then renders. Approve puts it in the phone feed.
- Song, music and sounds are organiser uploads into the public `brand`
  bucket (signed upload url from `POST /uploads`).
- Transitions are presets (cut / fade / slide / zoom) plus an optional
  uploaded sound. No AI in the cut yet (Gemini quota).
- Exports: raw clips zip and FCPXML 1.10 zip (Resolve). Media paths are
  relative; Resolve may ask to relink. Captions ship as SRT.

## Web app follows the design decisions (Dev B)

- apps/web replaced: Dashboard, Campaigns, campaign page (quests, publish,
  final video settings), review with timeline and clip swap, export, Brand
  Assets. Colour version A by default, C from the account popup.
- Built from `trUeGC design decisions.md` only; the mockup could not be
  opened. Check the screens against it.
- "Upload clip" on published quests is not in the design: it stands in for the
  phone app until that exists.
- The old quest-only flow is no longer shown in the web app.

## Attendee consent to image use (2026-12-12, Dev A)

- Nobody films without agreeing to the terms that their clips, including
  their image and voice, can be used as marketing material (edited, cut
  together, published in ads and on screens).
- Demo now: the phone app asks on "Who's filming" (checkbox, Continue
  disabled until ticked), stored per person + terms version on the phone.
  Changing `TERMS_VERSION` (apps/mobile/src/terms.ts) asks everyone again.
- REQUIRED when real auth lands: sign-up cannot complete without accepting
  the terms. Store consent server-side (user id, terms version, timestamp)
  and have `POST /submissions` refuse users without consent for the current
  version. The terms text needs a legal review before launch (open: minimum
  age, withdrawal of a used clip, people filmed in the background).

## Control panel and agents (Dev B)

- The dashboard is now a control panel: campaign list, five agent spheres and
  the sidequests of the picked campaign. This goes past the design decisions
  (no analytics or AI screens), by Dev B's choice.
- The spheres are the five pipeline steps (quality, safety, criteria, ranking,
  editor), not five separate AI agents. States come from submission and cut
  statuses; quality, safety and criteria run as one job, so they move together.
- A new campaign takes 1, 2, 3 or 4 sidequests. Two is hook + content:
  publishing no longer requires a cta quest (changed in apps/api, tell Dev A).
- Prompt: the "Avoid:" part of a quest now fails the criteria and sets
  brandSafe false (before, a clip insulting the festival scored 92).

## Control panel and Studio (Dev B)

- Replaces the single panel above: Control panel is the organiser's overview
  (numbers, campaigns, to do, videos); Studio is where the five steps work as
  characters. "Replay" walks them through the real results of a campaign.
- gemini-flash-lite times out on the 1080x1920 50 fps fixture clip (old and
  new prompt alike); flash passes it. Run the demo with
  GEMINI_MODEL=gemini-flash-latest.

## Four agents (Dev B)

- Safety and Criteria are now two Gemini calls per clip (before: one). A clip
  Safety rejects is not sent to Criteria. Twice the Gemini quota per clip.
- Editor: `buildTimeline` calls Claude (claude-opus-5-5) with
  ANTHROPIC_API_KEY only. No key, refusal or bad answer fails the cut; there is
  no fallback. AI_MODE=stub keeps the placeholder timeline (no model).
- Campaign cuts are still built by the API without the Editor (Dev A).

## 2026-12-13 - The Editor is an agent with tools (campaign cuts)

- The script still drafts every campaign cut. "Edit with AI" hands a copy of
  the draft to Claude (ANTHROPIC_API_KEY only, AI_MODE=real, no stub), which
  works with tools: looks at frames, trims, moves the camera, designs the way
  into each clip, sets type, draws SVG, places the website's icon, designs the
  end card and previews its own work. The result is a new version of the cut.
- Contracts (additive): TimelineClip.look, Timeline.edit (layers, fonts,
  endCardBackground, hideCaptions, notes).
- Renderer: draws them, and withStills() gives single frames. Dev A's folders
  apps/renderer and apps/api were changed for this; Dev A must pull before
  rendering a cut edited this way, or the edits are dropped.
- API: POST /cuts/:id/edit {brief?, website?} and GET /edits/:id (jobs are
  in memory). The website is read for its icon and share image only.
- Restraint is enforced in code, not only asked for: 16 layers, 4 at once
  over the footage, 2 added fonts, one flash, color correction only, small
  camera moves.
- Two sources of style, chosen per campaign (settings.brandSource): "manual"
  (a PDF uploaded to the brand bucket, which is public by url) or "template"
  (the campaign colors, the organiser's font and logo, an icon file or website).
- Thumbnails live in Timeline.thumbnail (jsonb, no migration): the organiser
  uploads one, or POST /cuts/:id/thumbnail takes the frame where the Criteria
  agent saw the hook quest done; the Editor agent picks its own when it edits.
- Variety is checked in code: headlines of neighbouring clips may not share
  place and size, clips may not all come in the same way, each needs a visible
  camera move; a repetitive edit is sent back once. Earlier versions' layouts
  and the brand's story screenshots (settings.references) go to the Editor.
- AI edit: captions are off unless the Editor turns them on, and no clip has to
  carry text.

## Judging model (Dev A, 2026-12-13)

- Demo runs on flash-lite (flash free quota runs out after a few clips), flash
  is only the backup. The two were never compared on the same clips.
  Replaces the earlier GEMINI_MODEL=gemini-flash-latest note.

## Places and deadlines in a quest (2026-12-13)

Built by Dev B (`apps/api/src/quest-limits.ts`): a place is taken when a clip
is sent, one per person, and there is no separate sign-up. The first idea, kept
below, said signing up takes the place.

- A quest has a maximum number of places and a deadline, both optional.
- A person **signs up** to take part in a quest and takes one place. When every
  place is taken, nobody else can sign up.
- If their clip is **rejected** and there is **still time**, the place is freed:
  they or someone else can take it. After the deadline nothing changes.
- A closed or full quest stays visible, with the reason.
- Fields the phone already reads when they exist: `Quest.closesAt` (ISO),
  `Quest.spots` (number), `Quest.taken` (number). Contracts change is additive.
- The API must enforce it (two people must not take the last place). It needs a
  sign-up record per person and quest, so a new migration (Dev A owns them).
- Open: does a sign-up without a clip expire before the deadline?
- Until then the phone shows invented numbers (mockup) and blocks nothing:
  `apps/mobile/src/availability.ts`, `MOCK`.
