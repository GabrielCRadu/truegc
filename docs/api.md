# API (apps/api)

Base url: `API_BASE_URL` (default `http://localhost:8787`). JSON in and out.
Types are the Zod schemas in `packages/contracts` (Quest, Brand, Submission,
Analysis, Cut, Timeline, User). No auth. CORS open.

Header `x-organiser-id` is optional; it defaults to the seeded organiser
`00000000-0000-0000-0000-000000000001`.

Errors: `{ "error": string, "details"?: unknown }` with status 400 (bad
input), 404 (not found, including ids that are not uuids), 409 (wrong
state) or 500.

## Users

| Method | Path | Body | Returns |
|---|---|---|---|
| GET | /users?role=attendee\|organiser | - | `User[]` |

## Quests

| Method | Path | Body | Returns |
|---|---|---|---|
| POST | /quests | `CreateQuestInput` `{ title, description, brand? }` | 201 `Quest` (criteria generated from the text) |
| GET | /quests | - | `Quest[]` newest first |
| GET | /quests/:id | - | `Quest` |
| PUT | /quests/:id/brand | `Brand` | `Quest` |

## Submissions (upload flow)

1. `POST /submissions` with `{ questId, attendeeId, contentType? }`
   -> 201 `{ submission, uploadUrl }` (status UPLOADED)
2. Client `PUT`s the raw file bytes to `uploadUrl` with header
   `content-type: video/mp4` (or the contentType sent in step 1)
3. `POST /submissions/:id/done` -> 202 `Submission` (status PROCESSING)
4. Poll `GET /submissions/:id` until status is SCORED or REJECTED

| Method | Path | Body | Returns |
|---|---|---|---|
| POST | /submissions | `CreateSubmissionInput` | 201 `{ submission, uploadUrl }` |
| POST | /submissions/:id/done | - | 202 `Submission` (409 unless UPLOADED, 409 if the file was not PUT yet) |
| GET | /submissions/:id | - | `Submission` (with `analysis` once processed) |
| GET | /submissions/:id/video | - | 302 redirect to a playable (signed) url |
| GET | /submissions?attendeeId=... | - | `Submission[]` newest first |
| GET | /quests/:id/submissions | - | `Submission[]` best score first, unscored last |

## Cuts

`POST /quests/:id/cuts` answers 202 at once with a Cut in status RENDERING;
ranking, timeline building and rendering run in the background. Poll
`GET /cuts/:id` until READY (then `videoUrl` is set) or FAILED (`error` set).

| Method | Path | Body | Returns |
|---|---|---|---|
| POST | /quests/:id/cuts | - | 202 `Cut` (returns the running cut if one is RENDERING) |
| GET | /quests/:id/cuts | - | `Cut[]` newest first |
| GET | /cuts/:id | - | `Cut` |
| POST | /cuts/:id/approve | - | `Cut` status APPROVED (409 unless READY) |

Body types for clients: `CreateQuestBody`, `CreateSubmissionBody` (contracts).

## Misc

| Method | Path | Returns |
|---|---|---|
| GET | /health | `{ ok: true, store: "supabase" \| "memory" }` |

## Worker

One API process runs the worker (default). It polls the DB every
WORKER_POLL_SEC for PROCESSING clips and RENDERING cuts, so work created by
any API instance is picked up. Run other instances with `WORKER=off`.
