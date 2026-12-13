# Phase 1 - Dev A - Platform

Owns: apps/api, apps/renderer, apps/mcp.
Partner: Dev B builds packages/ai (scoring, ranking, timeline).
Contract with Dev B: you call functions exported from packages/ai:
`analyzeClip(file, quest, submissionId, opts?) -> Analysis`,
`questToCriteria(text) -> Criterion[]`, `rankClips(analyses, quest) -> ranked ids`,
`buildTimeline(quest, analyses, brand, clipUrls) -> Timeline` (see decisions.md).
Until they are real, use stubs that return fixture JSON.

Start every Claude Code session with:
"Read CLAUDE.md and docs/P1_DEV_A_PLATFORM.md. I am on task N."

---

## Step 0 - together

- [x] pnpm monorepo with the folders from CLAUDE.md, shared tsconfig
- [x] packages/contracts: Quest, Criterion, Submission, Analysis, Timeline (Zod)
- [x] Supabase project, .env.example (SUPABASE_*, GEMINI_API_KEY,
      ANTHROPIC_API_KEY), both devs have working keys
- [ ] fixtures/: film 8-10 short clips on your phones right now (good, dark,
      blurry, floor, off-topic, one that says the quest phrase)
- [x] packages/ai exports the 4 functions above as stubs

---

## Tasks

1. **DB + storage**
   - [x] Supabase migrations in apps/api/supabase/migrations (deployed by
         the GitHub integration on push to main)
   - [x] Tables: quests, submissions (status, storage path, analysis jsonb,
         score), cuts (timeline jsonb, status, video url), brand (one row per
         quest: logo url, colors, font, cta text)
   - [x] Storage buckets: uploads, renders, brand
   - [x] Seed script: 1 organiser, 2 quests, fixture clips uploaded

2. **API**
   - [x] `POST /quests` (calls questToCriteria, saves criteria),
         `GET /quests`, `GET /quests/:id`, `PUT /quests/:id/brand`
   - [x] `POST /submissions` -> signed upload URL; `POST /submissions/:id/done`
         -> starts processing
   - [x] `GET /quests/:id/submissions` (sorted by score), `GET /submissions/:id`
   - [x] `POST /quests/:id/cuts` -> rank + build timeline + render;
         `GET /cuts/:id`; `POST /cuts/:id/approve`
   - [x] CORS on, JSON errors, no auth (organiser id in header for demo)

3. **Job runner**
   - [x] In-process: on `done`, set PROCESSING, call analyzeClip, save
         Analysis, set SCORED or REJECTED. Max 2 jobs in parallel. On error
         set REJECTED with reason "processing error"
   - [ ] Checkpoint 1 with Dev B: fixture clip -> SCORED via API

4. **Renderer**
   - [x] Remotion composition "HookContentCta", 1080x1920, props = Timeline
   - [x] Each clip: object-fit cover (center crop), trimmed to start/end
   - [x] Brand: logo corner overlay, captions in brand font and color, final
         CTA card (3s) with ctaText and logo, simple fade transitions
   - [x] `renderCut(timeline) -> mp4 path` using @remotion/renderer locally,
         then upload to renders bucket and save url
   - [ ] Fallback if stuck: ffmpeg concat + drawtext + logo overlay

5. **MCP server**
   - [x] Tools wrapping the API: list_quests, create_quest, get_top_clips,
         build_cut, get_cut
   - [ ] Test from Claude: "create a quest", "show the top clips", "build a cut"
   - [ ] Fallback: skip if behind; finish it in phase 2

---

## Checkpoint 2 (end of phase 1)

- [x] `pnpm e2e`: seed -> process fixtures -> build cut -> mp4 in storage
- [ ] Same through MCP from Claude
- [ ] API frozen: from now on only bugfixes and additive endpoints

---

## Later (full scope)

- [ ] Cloudflare R2 storage + tus resumable uploads
- [ ] Durable workflow engine (Inngest or Temporal) with the full state
      machine: UPLOADED -> NORMALIZED -> CHECKED -> MODERATED -> ANALYZED ->
      RANKED, idempotent steps, retries with backoff
- [ ] Human review queue API: uncertain moderation, organiser overrides
      (approve, reject, not brand-safe, pin, exclude)
- [ ] OpenAPI v1 spec + generated packages/api-client, staging environment
- [ ] Renderer: second template "single", subject-aware crop from tracks
      (face/person/logo) with blurred-fill fallback, music bed with ducking,
      -14 LUFS final loudness, platform safe zones (TikTok / Reels / Shorts)
- [ ] Brand kit upload + validation: SVG/PNG with alpha, font license flag,
      overlays/transitions with alpha (WebM VP9 / ProRes 4444), SFX
      loudness normalization
- [ ] Remotion Lambda (or Cloud Run) for parallel cloud rendering; needs a
      Remotion company license
- [ ] MCP: OAuth per organiser, approve_render tool
- [ ] Load test for upload bursts (headliner moment), autoscaling, queue
      backpressure
- [ ] CI smoke render of fixture timelines, CODEOWNERS + PR review flow
- [ ] Move the API to the cloud so the app works with no laptop on (Railway
      suggested, about 5 USD a month): Dockerfile with ffmpeg and Chrome for
      the renderer, an access key on the API (it has none), WORKER=off on the
      laptops, new APK and web pointing at the cloud url. Test a render there
      first: it needs a lot of memory
