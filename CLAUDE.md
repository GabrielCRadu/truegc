# trueGC - shared rules for Claude Code

Two developers (Dev A, Dev B) work in this one repo, each with Claude Code.
This file is read by both sessions. Keep it short and current.

## What we are building

Festival attendees get quests from organisers/brands, film short clips in the
app, and an AI pipeline checks, moderates, scores and ranks them, then builds a
branded cut (hook / content / CTA). Organisers use a web app or Claude via MCP.

Demo flow that MUST work:
organiser creates quest (web) -> attendee films + uploads (phone) -> clip gets
scored with evidence (web) -> organiser clicks "build cut" -> branded vertical
video renders -> organiser approves and downloads. Same quest/scores/cut also
reachable from Claude via MCP.

## Phases

| Phase | Dev A | Dev B |
|---|---|---|
| Step 0 | Together: scaffold, contracts, keys, fixtures | same |
| Phase 1 | docs/P1_DEV_A_PLATFORM.md | docs/P1_DEV_B_INTELLIGENCE.md |
| Phase 2 | docs/P2_DEV_A_MOBILE.md | docs/P2_DEV_B_WEB.md |
| Final | Together: e2e rehearsal, backup demo video, pitch | same |

Checkpoints (both stop, merge, test together):
1. A fixture clip goes upload -> scored through the API
2. End of phase 1: fixture clips -> rendered branded cut via API + MCP
3. Phone upload shows up scored in the web app
4. Feature freeze. After this only bugfixes.

If a task gets stuck: stop, take the fallback written next to it, note it in
docs/decisions.md, move on.

## Repo layout and ownership

```
                 Phase 1   Phase 2
apps/api/        Dev A     Dev A (bugfixes only)   Hono API + job runner
apps/mcp/        Dev A     Dev A (bugfixes only)   MCP server over the API
apps/renderer/   Dev A     Dev A (bugfixes only)   Remotion template + render
apps/mobile/     -         Dev A                   Expo attendee app
apps/web/        -         Dev B                   React organiser app
packages/ai/     Dev B     Dev B (bugfixes only)   ffmpeg checks, Gemini, Claude
packages/contracts/ BOTH   BOTH                    Zod schemas
fixtures/        BOTH      BOTH                    Test clips + expected results
docs/            BOTH      BOTH                    Plans, decisions.md
```

Everything is TypeScript (one language, shared Zod types, no codegen).

## Rules for every Claude Code session

1. Only edit folders you own. Need a change elsewhere? Tell the other dev.
2. packages/contracts: additive changes only, tell the other dev before push.
3. Build against fixtures/stubs until the real thing exists. Never wait.
4. Work on main with small commits, `git pull --rebase` before every push.
   No PR reviews; checkpoints replace them.
5. Before pushing: typecheck passes for the folders you touched.
6. No secrets in code. Read from env; add new keys to .env.example.
7. Code and comments in English, no diacritics, no emojis.
8. Prefer the simplest thing that demos well. No new infrastructure.
9. Database changes are migrations in `apps/api/supabase/migrations/`
   (Dev A owns them; Dev B asks). Pushing to main DEPLOYS new migrations to
   the live Supabase project via the GitHub integration. Never edit a
   migration that is already on main; add a new one. A failing migration
   blocks the deploy, so test it before pushing.

## Contracts (packages/contracts, Zod)

Submission status:
```
UPLOADED -> PROCESSING -> SCORED
                      \-> REJECTED (quality or safety, with reason)
```
Plus `brandSafe: boolean` on SCORED (false = excluded from brand cuts).

Analysis (one per clip):
```
{
  submissionId,
  quality:  { blackRatio, blurScore, loudnessLufs, durationSec, ok, reason? },
  safety:   { rejected, brandSafe, reason? },
  criteria: [{ id, passed, confidence, evidenceSec, reason }],
  roles:    { hook, content, cta },     // 0..1
  bestSegment: { startSec, endSec },
  summary: string,
  score: number                          // 0..100
}
```

Timeline (renderer input):
```
{
  questId, template: "hook-content-cta",
  clips: [{ submissionId, url, startSec, endSec, role }],
  captions: [{ text, startSec, endSec }],
  brand: { logoUrl?, primaryColor, accentColor, font, ctaText }
}
```
Output: 1080x1920, 30 fps, H.264, loudness normalized.

## Places and deadlines (not built yet)

Quests will have a deadline and a maximum of places taken by signing up; a
rejected clip frees the place while there is time. Read
"Places and deadlines" in docs/decisions.md before building campaigns, quests or
submissions. In the web app the organiser sets `closesAt` and `spots`.

## Stack

- Supabase: Postgres, Storage (uploads + renders), Auth (or skip auth: demo
  users seeded, one organiser, a few attendees)
- API: Node + Hono, in-process job runner (no queue service)
- AI: ffmpeg (ffprobe, blackdetect, blurdetect, ebur128) for quality;
  Gemini Flash (video + audio in, structured JSON out) for safety, criteria,
  roles, best segment; Claude API for quest -> criteria, ranking top N,
  timeline building. API keys, not a subscription
- Renderer: Remotion, rendered locally on the API machine (no Lambda)
- MCP: TypeScript MCP SDK, Streamable HTTP, no OAuth (demo only)
- Mobile: Expo + expo-camera (works in Expo Go, no native build needed)
- Web: React + Vite + Tailwind

## Out of scope for now (roadmap)

Each plan file ends with a "Later" section holding its part of the full scope.
Summary:

On-device quality checks and live coaching, resumable uploads, offline queue,
geofence/timetable checks, dedicated moderation vendor and human review queue,
pose/logo specialist models, embeddings and dedupe, subject-aware crop,
music bed and ducking, brand kit validation, FCPXML/OTIO export, desktop
packaging (Tauri), OAuth, autoscaling, cost tracking.
