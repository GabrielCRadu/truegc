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
