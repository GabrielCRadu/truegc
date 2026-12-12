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

---

# Campaigns (design decisions 2026-12-12)

See `trueGC design decisions.md`. Types: `Campaign`, `VideoSettings`,
`BrandKit`, `BrandAsset`, `FeedItem`, `Profile` and the `*Body` request types
in `packages/contracts`. The quest-only endpoints above keep working.

Stages: `DRAFT` (created) -> `FILMING` (after publish) -> `READY` (a final
video was approved). Quests in a campaign are `DRAFT` until publish.
Multi-cut: one quest per part (role `hook`, `content` (1..n, by `position`),
`cta`). Single video: one quest (role null), the final video is one chosen
clip with the overlays and song.

Quest criteria are built from the fields, no AI call: `visible` -> visual,
`said` -> phrase, `vibe` -> action. `avoid` goes into the analysis prompt
(quest description).

## Campaigns and quests

| Method | Path | Body | Returns |
|---|---|---|---|
| POST | /campaigns | `CreateCampaignBody` `{ name, type, coverUrl? }` | 201 `Campaign` (DRAFT, default settings) |
| GET | /campaigns?stage=FILMING&published=1 | - | `Campaign[]` newest first; `published=1` keeps only PUBLISHED quests (phone) |
| GET | /campaigns/:id | - | `Campaign` |
| PATCH | /campaigns/:id | `UpdateCampaignBody` `{ name?, coverUrl?, settings? }` (settings partial, merged) | `Campaign` |
| POST | /campaigns/:id/quests | `QuestFieldsBody` | 201 `Quest` (DRAFT) |
| PATCH | /quests/:id | `QuestFieldsBody` (partial) | `Quest` (409 unless DRAFT) |
| DELETE | /quests/:id | - | 204 (409 unless DRAFT) |
| POST | /campaigns/:id/publish | - | `Campaign` FILMING, quests PUBLISHED. 409 when: single without exactly 1 quest, multi without a hook, a content and a cta quest |

## Brand Assets (per organiser)

| Method | Path | Body | Returns |
|---|---|---|---|
| GET | /brand-kit | - | `BrandKit` (defaults if never saved) |
| PUT | /brand-kit | `UpdateBrandKitBody` (partial) | `BrandKit` |
| POST | /uploads | `UploadUrlBody` `{ kind, fileName, contentType }` | `{ uploadUrl, url }`: PUT the file to uploadUrl, then use url (public) |
| POST | /brand-kit/assets | `AddBrandAssetBody` `{ kind, name, url }` | 201 `BrandAsset` |
| DELETE | /brand-kit/assets/:id | - | 204 |

Upload any file (cover, logo, font, song, sound, reference video) with
`POST /uploads`, then save the url where it belongs (campaign coverUrl,
brand-kit logoUrl/fontUrl, quest referenceVideoUrl) and, for the asset
library, `POST /brand-kit/assets`. Songs and sounds are referenced from
`VideoSettings.songAssetId` / `transitionSoundAssetId`.

## Review and export

| Method | Path | Body | Returns |
|---|---|---|---|
| POST | /campaigns/:id/cuts | - | 201 `Cut` DRAFT with an automatic timeline (best SCORED brand-safe clip per part; single: best clip). 409 if no part has a clip |
| GET | /campaigns/:id/cuts | - | `Cut[]` newest first |
| PUT | /cuts/:id/parts/:index | `SwapPartBody` `{ submissionId, startSec?, endSec? }` | `Cut` (back to DRAFT if it was READY or FAILED). The clip must be SCORED and from that part's quest |
| POST | /cuts/:id/render | - | 202 `Cut` RENDERING (from DRAFT, READY or FAILED). Poll `GET /cuts/:id` |
| POST | /cuts/:id/approve | - | `Cut` APPROVED (409 unless READY); campaign stage READY; video goes to the feed |
| GET | /cuts/:id/export/raw.zip | - | ZIP of the original clips used in the timeline |
| GET | /cuts/:id/export/resolve.zip | - | ZIP with `timeline.fcpxml` + the clips (DaVinci Resolve: File > Import > Timeline) |

The AI edit (MP4) is `Cut.videoUrl` once READY; add `?download=cut.mp4`
for a download link.

## Phone

| Method | Path | Returns |
|---|---|---|
| GET | /feed | `FeedItem[]` approved videos, newest first |
| GET | /users/:id/profile | `Profile`: quest count, own videos with state CHECKING / SCORED / IN_FEED / REJECTED |
| GET | /campaigns?stage=FILMING&published=1 | quests grouped by campaign |

### Exports (any cut with a timeline)

- `GET /cuts/:id/export/raw.zip` - original clips (`clips/01-hook-<creator>.mp4` ...) + README with in/out points.
- `GET /cuts/:id/export/resolve.zip` - `<name>.fcpxml` (FCPXML 1.10, 1080x1920 30 fps, media paths relative to the zip root), `clips/`, `music/` (if set), `captions.srt`, README. DaVinci Resolve: File > Import > Timeline.

Both are streamed downloads (`content-disposition: attachment`). Use them as plain links in the web app.

## Terms

`GET /terms?lang=ro` returns the latest image-use terms
`{ version, lang, title, agree, points[] }` (contract `Terms`, new, additive).
The text lives in the `terms` table: publish a change as a new `version` in a
new migration and attendees are asked to agree again.

## Sign-in (attendee app)

- `POST /auth/code {email}` -> 204, Supabase Auth mails a one-time code.
- `POST /auth/verify {email, code, name, termsVersion}` -> `User`. Creates the
  account on the first sign-in; 409 if the terms version is not the current one.
- `POST /auth/consent {userId, termsVersion}` -> 204, accepts newer terms.

Demo level: no session tokens, the API still trusts the user id it is given.

Supabase dashboard setup (needed once, the built-in mailer only reaches project
team members, 2 per hour):
1. Authentication > Emails > SMTP Settings: enable custom SMTP (for example
   Gmail: smtp.gmail.com, port 465, the address and an app password).
2. Authentication > Emails > Templates: in both "Magic Link" and "Confirm
   signup" put `{{ .Token }}` in the body, so the mail contains the code.
