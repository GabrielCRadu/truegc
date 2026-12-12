# trueGC

Festival attendees get quests from organisers and brands, film short clips
in a mobile app, and an AI pipeline checks, moderates, scores and ranks them,
then renders a branded vertical cut (hook / content / CTA). Organisers work from a web app or from Claude via MCP.

## Demo flow

1. Organiser creates a quest (web)
2. Attendee films and uploads a clip (phone)
3. Clip is scored with evidence (web)
4. Organiser clicks "build cut" and a branded 1080x1920 video renders
5. Organiser approves and downloads

The same quests, scores and cuts are reachable from Claude via MCP.

## Stack

TypeScript monorepo (pnpm) with shared Zod contracts.

| Folder | What |
|---|---|
| `apps/api` | Hono API + in-process job runner |
| `apps/mcp` | MCP server over the API |
| `apps/renderer` | Remotion template + local render |
| `apps/mobile` | Expo attendee app |
| `apps/web` | React + Vite + Tailwind organiser app |
| `packages/ai` | ffmpeg quality checks, Gemini analysis, Claude ranking/timeline |
| `packages/contracts` | Zod schemas |
| `fixtures/` | Test clips + expected results |

Backend: Supabase (Postgres + Storage). AI: Gemini Flash and the Claude API.

## Docs

- [CLAUDE.md](CLAUDE.md) - shared rules, timeline, contracts, ownership
- [docs/P1_DEV_A_PLATFORM.md](docs/P1_DEV_A_PLATFORM.md) - phase 1, API / renderer / MCP
- [docs/P1_DEV_B_INTELLIGENCE.md](docs/P1_DEV_B_INTELLIGENCE.md) - phase 1, AI pipeline
- [docs/P2_DEV_A_MOBILE.md](docs/P2_DEV_A_MOBILE.md) - phase 2, mobile app
- [docs/P2_DEV_B_WEB.md](docs/P2_DEV_B_WEB.md) - phase 2, organiser web app
