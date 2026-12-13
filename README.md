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
  quest text visible while recording, a warning when the phone is turned
  sideways.
- Preview before sending, with a confirmation step.
- Feed with approved videos and a profile with your own clips, their status
  and, when rejected, the reason.
- Romanian by default, monochrome light theme.

### Organiser app (`apps/web`)

- Control panel with campaign numbers, things to do and finished videos.
- Campaigns with one or several quests.
- Studio that shows each processing step on the real results.
- Review screen: preview the sequence, swap clips, approve, and export the
  video, the raw clips or a DaVinci Resolve project.
- "Edit with AI": an agent reworks the draft (trims, camera moves, transitions,
  type, graphics, end card) and saves it as a new version.
- Brand assets: colours, logo, fonts and songs. The video style comes from
  these or from a brand manual (PDF).
- Video thumbnails: upload one or take the suggested frame.

The organiser side has no login yet: it works as a single demo organiser.

### AI pipeline (`packages/ai`)

| Step | What it does | Runs on |
|---|---|---|
| Quality | rejects shaky, blurry, dark, too short or too long clips | ffmpeg |
| Safety | rejects unsafe clips, marks those a brand should not publish | Gemini |
| Speech | when a quest asks for words, transcribes the clip without seeing the quest; code matches the phrase | Gemini |
| Criteria | describes what is on screen, then judges each part of every requirement | Gemini |
| Ranking | orders the best clips | Gemini |
| Editor | builds single-quest timelines and reworks campaign drafts on request | Claude |

Score (0-100):

- A clip that misses a requirement gets at most 20, an off-topic one 15.
- A passing clip gets 50-100 for steadiness, sharpness, sound and hook.
- Filming faults such as a finger on the lens lower the score of a good clip
  without removing it.
- Only clips scoring 50 or more go into a video.

Analysis runs on Gemini Flash-Lite, with Gemini Flash as backup when it is out
of quota or unavailable.

### API and renderer (`apps/api`, `apps/renderer`)

A Hono API with an in-process job runner processes clips and renders videos
with Remotion on the same machine: 1080x1920, 30 fps, H.264, with captions,
transitions, logo, song and end card. Data, files and sign-in are on Supabase.

## Advanced: run it from Claude (MCP)

trueGC also works without opening the web app. An MCP server (`apps/mcp`,
Streamable HTTP) lets Claude do the organiser's main flow in plain language:

- create and publish a campaign with its quests,
- see the best clips with their score and the evidence behind it,
- draft a video, swap a clip, render it and approve it,
- get the finished video and the export links.

```bash
pnpm --filter @truegc/mcp start     # MCP on port 8788, needs the API running
claude mcp add --transport http truegc http://localhost:8788/mcp
```

Then ask, for example: "What are the best clips in the Hackstage campaign?" or
"Build the campaign video and use the second clip for the opening". The tools
are listed in [apps/mcp/README.md](apps/mcp/README.md). The server has no
authentication: run it only on a network you trust.

## Running it

You need Node, pnpm 9, ffmpeg (with libvidstab) and a Supabase project (or `STORE=memory` to
work without one).

```bash
pnpm install
cp .env.example .env        # fill in the keys

pnpm --filter @truegc/api dev       # API on port 8787
pnpm --filter @truegc/web dev       # organiser app
pnpm --filter @truegc/mobile start  # attendee app, opens in Expo Go
```

- `AI_MODE=real` turns on the real analysis; without it the results are
  placeholders. It uses Gemini quota for every clip. "Edit with AI" and
  single-quest cuts also need `ANTHROPIC_API_KEY`.
- `GEMINI_MODEL` and `GEMINI_FALLBACK_MODEL` change the analysis models.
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
| `apps/mcp` | MCP server over the API |
| `apps/mobile` | Expo attendee app |
| `apps/web` | React, Vite and Tailwind organiser app |
| `packages/ai` | quality checks, analysis, ranking, editor |
| `packages/contracts` | Zod schemas shared by everything |
| `fixtures/` | test clips and expected results |

## Docs

- [docs/api.md](docs/api.md) - API reference and sign-in setup
- [docs/decisions.md](docs/decisions.md) - decisions taken along the way
- [docs/STATUS.md](docs/STATUS.md) - what is left to do
- [CLAUDE.md](CLAUDE.md) - shared rules, contracts, folder ownership
