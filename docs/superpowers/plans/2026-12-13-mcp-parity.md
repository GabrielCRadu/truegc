# MCP parity with the web app Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Everything an organiser can do in `apps/web` can be done from Claude through `apps/mcp`.

**Architecture:** `apps/mcp` stays a thin client of the HTTP API; no API changes are needed, every web action already has an endpoint. `server.ts` is split by area so tools stay small. The only logic of its own is safe file input and clip preview frames.

**Tech Stack:** `@modelcontextprotocol/sdk`, Streamable HTTP (stateless), Zod, ffmpeg for previews, the existing smoke test with a mock API.

**Spec:** this document (request of 2026-12-13); API in [docs/api.md](../../api.md).

## Scan (2026-12-13)

**Works today** (smoke test passes, checked live with read calls): 11 tools - list/create quests, top clips, build/get/approve cuts, list/create campaigns, draft/swap/render campaign cut.

**Missing compared with the web app:**

| Web screen | Missing in MCP |
|---|---|
| Control panel | overview and to-do list |
| Campaign page | full details, edit name/cover/settings, add/edit/delete quest, publish on its own |
| Review | list existing cuts (a new chat cannot find one), trim a clip, watch clips |
| Studio | AI edit, thumbnail, style presets |
| Brand assets | read and edit the kit, upload logo/font/song/manual, delete |
| Clips | upload a clip, open one clip with its measures and transcript |

**Problems in what exists:**

1. Listens on all interfaces with no auth and `access-control-allow-origin: *`: anyone on the hotspot, or any web page in the browser, can call it.
2. `create_campaign` creates first and validates later: a bad quest set leaves a half campaign that nothing can delete.
3. `create_campaign` still offers `vibe`, which the API ignores.
4. `create_quest` and `build_cut` make quest-only items the web app never shows.
5. `get_top_clips` does not say which clips are good enough for a video (score 50+).

## Decisions needed from the team

| # | Question | Default used by this plan |
|---|---|---|
| 1 | Where do renders run? `render_cut`, AI edit and suggested thumbnails run on the machine whose API the MCP calls, and Dev A's laptop should not render. | MCP on Dev A's laptop with `API_BASE_URL` set to the rendering machine's API. No code needed. |
| 2 | Remove the quest-only tools (`list_quests`, `create_quest`, `build_cut`)? | Remove. |

## Global Constraints

- Only `apps/mcp` changes. `packages/contracts` schemas are imported, not copied.
- A tool call returns within 45 s (clients give up at 60 s); long work returns an id to poll.
- Every result: a short readable summary, then `JSON:`. Ids always included.
- `readOnlyHint` on reads, `destructiveHint` on delete and replace.
- Tests never touch the live database, Gemini or Claude.
- Code and descriptions in English, no diacritics, no emojis. No new npm dependency.

## Review Focus

- Invalid quest set in `create_campaign`: nothing is created (Task 1).
- API fails halfway through a multi-step tool: the message names what was already created (Task 1).
- A file path outside the upload folder, a file over 50 MB or an unexpected type: refused before reading (Task 4).
- `render_cut` or `edit_cut_with_ai` called twice: one job, clear message (Task 5).
- Rendering machine unreachable: the error says which address failed (Task 1).

---

### Task 1: Split, lock down, fix

**Files:** Create `apps/mcp/src/format.ts`, `src/tools/campaigns.ts`, `clips.ts`, `cuts.ts`, `brand.ts`; Modify `src/server.ts`, `src/index.ts`, `src/api.ts`, `test/smoke.ts`, `test/mock-api.ts`.

**Interfaces:** Produces `type Register = (server: McpServer, ctx: { api: Api }) => void`, exported by each tools file; `ok()`, `fail()`, `safe()` in `format.ts`.

- [ ] **Step 1:** Smoke checks: a request with a foreign `Origin` gets 403; `create_campaign` with `multi` and no hook returns an error and the mock holds no new campaign; `vibe` is not in the input schema. Run, see them fail.
- [ ] **Step 2:** Move the existing tools into the new files without changing names.
- [ ] **Step 3:** Listen on `MCP_HOST` (default `127.0.0.1`), drop the `*` CORS header, refuse a foreign `Origin`; when `MCP_HOST` is not loopback and `MCP_TOKEN` is set, require `Authorization: Bearer`.
- [ ] **Step 4:** `create_campaign`: validate the whole quest set first (single = 1 quest; multi = one hook, one or more content; at most one cta); on a later API error include the campaign id.
- [ ] **Step 5:** Apply decision 2. `pnpm --filter @truegc/mcp smoke` passes, commit.

### Task 2: See everything

**Files:** `src/tools/campaigns.ts`, `clips.ts`, `cuts.ts`, `brand.ts`, `src/api.ts`, tests.

| Tool | Input | Returns |
|---|---|---|
| `get_overview` | - | per campaign: stage, clips per quest (checking / eligible / rejected), latest cut, to-do lines |
| `get_campaign` | `campaignId` | settings, quest fields (visible, said, avoid), cover, cuts |
| `get_top_clips` (extend) | `questId, limit` | adds `eligible` (score >= `MIN_CUT_SCORE`) |
| `get_clip` | `submissionId` | status, reason, quality measures, topic, transcript, criteria, watch url |
| `list_cuts` | `campaignId` | newest first: id, status, video url, thumbnail |
| `get_brand_kit` | - | colours, font, logo, assets with ids |

- [ ] **Step 1:** One smoke check per tool (fields above present). Run, fail.
- [ ] **Step 2:** Implement; to-do lines follow `apps/web/src/Dashboard.tsx` (render failed, waiting approval, quest with no eligible clip, not published).
- [ ] **Step 3:** Smoke passes, commit.

### Task 3: Edit campaigns

**Files:** `src/tools/campaigns.ts`, `src/styles.ts` (the 8 presets of `apps/web/src/looks.ts`), tests.

| Tool | Input | API |
|---|---|---|
| `update_campaign` | `campaignId, name?, coverUrl?, style?, settings?` (`VideoSettings.partial()`) | `PATCH /campaigns/:id` |
| `publish_campaign` | `campaignId` | `POST .../publish` |
| `add_quest` | `campaignId, title, role?, visible?, said?, avoid?` | `POST .../quests` |
| `update_quest` | `questId` + the same fields, all optional | `PATCH /quests/:id` |
| `delete_quest` | `questId` | `DELETE /quests/:id` |

- [ ] **Step 1:** Checks: `style: "Neon"` sends that preset's font and colours; editing a published quest returns the API's 409 in readable form. Fail.
- [ ] **Step 2:** Implement; `create_campaign` also accepts `settings` and `coverUrl`. Pass, commit.

### Task 4: Files

**Files:** Create `src/files.ts`; Modify `brand.ts`, `clips.ts`, tests.

**Interfaces:** Produces `readInput(src: { path?: string; url?: string }, allow: string[]): Promise<{ bytes: Uint8Array; name: string; contentType: string }>`. Exactly one of `path`/`url`; `path` must resolve inside `MCP_UPLOAD_DIR` (default `<repo>/uploads`, ignored by git); `url` is http(s); limit 50 MB.

| Tool | Input | API |
|---|---|---|
| `upload_asset` | `kind, path? / url?, name?` | `POST /uploads`, PUT, and `POST /brand-kit/assets` for song and sound; returns the public url |
| `update_brand_kit` | `primaryColor?, accentColor?, palette?, font?, logoUrl?, fontUrl?` | `PUT /brand-kit` |
| `delete_brand_asset` | `assetId` | `DELETE /brand-kit/assets/:id` |
| `upload_clip` | `questId, path, attendeeId?` (default: first attendee) | `POST /submissions`, PUT, `/done`; returns at once |

The brand manual is `upload_asset` kind `reference` then `update_campaign` with `manualUrl`.

- [ ] **Step 1:** Checks: `../` path refused, 51 MB refused, `.exe` refused, a good clip reaches the mock as PROCESSING. Fail.
- [ ] **Step 2:** Implement, add `uploads/` to `.gitignore`. Pass, commit.

### Task 5: Finish the video

**Files:** `src/tools/cuts.ts`, `src/api.ts`, tests.

| Tool | Input | API |
|---|---|---|
| `swap_clip` (extend) | adds `startSec?, endSec?` | `PUT /cuts/:id/parts/:index` |
| `edit_cut_with_ai` | `cutId, brief?` | `POST /cuts/:id/edit`; returns `editId` |
| `get_ai_edit` | `editId` | `GET /edits/:id`: status, steps, new `cutId` |
| `set_thumbnail` | `cutId, path? / url?` (none = suggested frame) | upload, then `POST /cuts/:id/thumbnail` |

- [ ] **Step 1:** Checks: trim values reach the API; a second AI edit while one runs returns the 409 text; thumbnail without input posts no url. Fail.
- [ ] **Step 2:** Implement. `edit_cut_with_ai` needs `ANTHROPIC_API_KEY` on the API machine; say so in the description. Pass, commit.

### Task 6: Let Claude look at a clip (optional)

**Files:** Create `src/preview.ts`; Modify `clips.ts`, tests.

**Interfaces:** Produces `get_clip_preview({ submissionId })` and `get_clip_preview({ cutId })`, each returning one `image` content item: 6 frames side by side, 240 px wide each (JPEG), made with ffmpeg from the video url.

- [ ] **Step 1:** Check: the result has an `image/jpeg` item; without ffmpeg it returns a readable error. Fail.
- [ ] **Step 2:** Implement. Pass, commit.

### Task 7: Rehearse and document

**Files:** `apps/mcp/README.md`, `.mcp.json` (repo root), `.env.example`.

- [ ] **Step 1:** Run the API on port 8790 with `STORE=memory AI_MODE=stub` and the MCP against it; from Claude: create a campaign, upload 3 fixture clips, build, swap, render, approve. Nothing live is touched.
- [ ] **Step 2:** Against the real API, read tools only, then the demo script once with the team's agreement.
- [ ] **Step 3:** README: tool list, `MCP_HOST`, `MCP_TOKEN`, `MCP_UPLOAD_DIR`, pointing at the rendering machine. Commit, push.

## Not covered

Deleting a campaign and re-judging a clip: the web app cannot do them either. Login: the API has none.
