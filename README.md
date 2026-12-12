# trueGC

trueGC turns what festival attendees film into branded video. Organisers and
brands publish quests, attendees film short clips on their phones, an AI
pipeline checks and scores every clip, and the best ones are assembled into a
vertical video that the organiser reviews and approves.

## How it works

1. The organiser creates a campaign in the web app and splits it into quests:
   what to film and where, what must be said and what to avoid.
2. Attendees sign in on the phone, pick a quest, film and send the clip.
3. Each clip is checked for technical quality and safety, scored against the
   quest, and shown with the evidence behind the score.
4. The organiser builds the video, swaps clips if needed and approves it.
5. The approved video can be downloaded and appears in the attendee feed.

## What works today

### Attendee app (`apps/mobile`)

- Sign in with a code sent by email, one account per phone. Accepting the
  terms (including use of your image in marketing) is required.
- Quests from every published campaign.
- In-app camera: front and back, screen flash for selfies, pinch zoom, the
  quest text visible while recording.
- Preview before sending, with a confirmation step.
- Feed with approved videos and a profile with your own clips and their status.
- Romanian by default, monochrome light theme.

### Organiser app (`apps/web`)

- Control panel with campaign numbers, things to do and finished videos.
- Campaigns with one or several quests.
- Studio that shows each processing step on the real results.
- Review screen: preview the sequence, swap clips, approve and export.
- Brand assets: colours, logo and other files used in the video.

The organiser side has no login yet: it works as a single demo organiser.

### AI pipeline (`packages/ai`)

| Step | What it does | Runs on |
|---|---|---|
| Quality | rejects dark, blurry, too short or too long clips | ffmpeg |
| Safety | rejects unsafe clips, marks those a brand should not publish | Gemini |
| Criteria | checks the quest requirements and picks the best segment | Gemini |
| Ranking | orders the best clips | Gemini |
| Editor | builds the timeline for single-quest cuts | Claude |

The score (0-100) is made of quest criteria (60), technical quality (20) and
hook strength (20). Campaign videos are currently assembled by the API,
without the Editor step.

### API and renderer (`apps/api`, `apps/renderer`)

A Hono API with an in-process job runner processes clips and renders videos
with Remotion on the same machine: 1080x1920, 30 fps, H.264, with captions,
logo, song and end card. Data, files and sign-in are on Supabase.

## Known limitations

- A clip that misses the quest can still get points for quality and hook, and
  requirements with several conditions are judged leniently. See
  [docs/handoff-scoring.md](docs/handoff-scoring.md).
- Without `AI_MODE=real` the scores are random placeholders.
- Only one machine may run the worker against the shared database.
- Rendered videos are large and start slowly on a weak connection.
- The API has no authorisation; it is meant for the demo only.

## Running it

You need Node, pnpm 9, ffmpeg and a Supabase project (or `STORE=memory` to
work without one).

```bash
pnpm install
cp .env.example .env        # fill in the keys

pnpm --filter @truegc/api dev       # API on port 8787
pnpm --filter @truegc/web dev       # organiser app
pnpm --filter @truegc/mobile start  # attendee app, opens in Expo Go
```

- `AI_MODE=real` turns on the real analysis. It uses Gemini quota for every
  clip, and single-quest cuts also need `ANTHROPIC_API_KEY`.
- `WORKER=off` on every machine except the one that processes clips.
- For the phone, set `EXPO_PUBLIC_API_URL` to the computer's LAN address, not
  `localhost`.
- Email sign-in needs SMTP configured in Supabase, see
  [docs/api.md](docs/api.md).

Checks: `pnpm typecheck` and `pnpm test`.

## Layout

TypeScript monorepo (pnpm) with shared Zod contracts.

| Folder | What |
|---|---|
| `apps/api` | API, job runner, database migrations |
| `apps/renderer` | Remotion template and local render |
| `apps/mobile` | Expo attendee app |
| `apps/web` | React, Vite and Tailwind organiser app |
| `packages/ai` | quality checks, analysis, ranking, timeline |
| `packages/contracts` | Zod schemas shared by everything |
| `fixtures/` | test clips and expected results |

## Docs

- [docs/api.md](docs/api.md) - API reference and sign-in setup
- [docs/decisions.md](docs/decisions.md) - decisions taken along the way
- [docs/STATUS.md](docs/STATUS.md) - what is left to do
- [CLAUDE.md](CLAUDE.md) - shared rules, contracts, folder ownership
