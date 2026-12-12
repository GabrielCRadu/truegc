# Campaigns: what the web app can use now (Dev A -> Dev B)

All live on main (API + migration). Full list with bodies: `docs/api.md`,
sections "Campaigns" and "Exports". Design: `trueGC design decisions.md`.

Contracts (additive, in `packages/contracts`): Campaign, VideoSettings,
BrandKit, BrandAsset, FeedItem, Profile, the `*Body` input types,
`TimelineClip.questId?`, `Timeline.template "single"`, options/music/transition.

Screens -> endpoints:

| Screen | Calls |
|---|---|
| Campaign list | `GET /campaigns?stage=DRAFT|FILMING|READY` |
| New campaign | `POST /campaigns {name, type: single|multi}` |
| Quests editor | `POST /campaigns/:id/quests`, `PATCH`/`DELETE /quests/:id` (draft only) |
| Publish | `POST /campaigns/:id/publish` (409 with the reason if not ready) |
| Final video settings | `PATCH /campaigns/:id {settings: {...}}` |
| Brand assets | `GET`/`PUT /brand-kit`, `POST /uploads` -> PUT file -> `POST /brand-kit/assets` |
| Review (multi) | `POST /campaigns/:id/cuts` (DRAFT timeline), `PUT /cuts/:id/parts/:index {submissionId}`, candidates = `GET /quests/:questId/submissions` |
| Review (single) | same; one part, swap = pick another ranked clip |
| Render / approve | `POST /cuts/:id/render`, poll `GET /cuts/:id`, `POST /cuts/:id/approve` |
| Export | links to `/cuts/:id/export/raw.zip` and `/cuts/:id/export/resolve.zip` |

Notes:
- Multi campaigns need exactly one hook and one cta, any number of content.
- Uploads (song, logo, font...) are PUT straight to the returned `uploadUrl`
  with the file's content-type; then register `url` as an asset.
- The old quest flow (`POST /quests`, `POST /quests/:id/cuts`) still works.

Final video settings, as the renderer applies them:
- `musicVolume` 0..1 is the organiser's level; the renderer halves it under
  clips with sound and brings it back up on the end card. Do not lower it.
- Songs shorter than the video stop (no loop). 0.5 s fade in, 1 s fade out.
- `transition`: cut, fade (default), slide, zoom. The transition sound plays
  at each clip change, max 2 s.
- `endCard` off: the video ends with the last clip (8-frame fade out).
- `logoOverlay` off hides the corner logo only; the end card keeps its logo.
- Brand font: upload the font file, set `fontUrl` and `font` (the family
  name) in the brand kit.
- Single video uses one clip only (the chosen one).
- A broken song/sound/font url is skipped, the render still finishes.

## Quest text language

The phone app is in Romanian and shows the quest fields (`title`, `visible`,
`said`, `vibe`, `avoid`) exactly as typed. Please ask the organiser to write
them in Romanian (hint or placeholder in the quest form), otherwise the screen
mixes two languages.

## Vibe is no longer used

Attendees now see one prompt: what to film (`visible`) and say (`said`).
`vibe` is not shown, not scored and not in the description any more. Please
remove the field from the quest form, and word the `visible` field as "what to
film and where".

## Contracts

New `Terms` schema (additive): `GET /terms?lang=ro`.

## Same data on web and phone

Both read through the API. To see the same quests and campaigns, the web must
talk to the API connected to the shared Supabase project: `GET /health` has to
answer `"store":"supabase"` (an API started without the keys keeps its own data
in memory). The phone lists only published campaigns in the FILMING stage;
drafts show in the web only.
