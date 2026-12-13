# @truegc/mcp

MCP server over the trueGC HTTP API (docs/api.md). Streamable HTTP, stateless,
no auth (demo only).

## Run

```
pnpm --filter @truegc/mcp start     # reads ../../.env
pnpm --filter @truegc/mcp dev       # same, with watch
pnpm --filter @truegc/mcp smoke     # mock API + MCP client, no real API needed
```

Endpoints: `POST /mcp` (MCP), `GET /health`.

## Env

| Var | Default | |
|---|---|---|
| `MCP_PORT` | `8788` | port of this server |
| `API_BASE_URL` | `http://localhost:8787` | trueGC API, used for all API calls |
| `PUBLIC_API_BASE_URL` | `API_BASE_URL` | optional; base for links shown to the user (clip watch urls). Set it to a url reachable from where Claude runs (e.g. the API tunnel url) when using claude.ai or another machine |

API requests time out after 20 s.

## Tools

- `list_campaigns()`
- `create_campaign({ name, type, quests, publish = true })`
- `get_top_clips({ questId, limit = 5 })`
- `build_campaign_cut({ campaignId })` drafts the video, nothing is rendered yet
- `swap_clip({ cutId, partIndex, submissionId })`
- `render_cut({ cutId })` starts a render (about 3 min); follow it with `get_cut`
- `get_cut({ cutId })`
- `approve_cut({ cutId })` only when the cut is READY (API answers 409 otherwise)

Deprecated, kept for quests outside a campaign (the web app does not show them):

- `list_quests()`, use `list_campaigns`
- `build_cut({ questId, wait = false })`, use `build_campaign_cut` and
  `render_cut`. `wait=true` waits at most 45 s (MCP clients time out tool calls
  at 60 s).

Ids must be uuids; other values are rejected without calling the API.

## Connect from Claude

- Claude Code: `claude mcp add --transport http truegc http://localhost:8788/mcp`
- Claude Desktop / claude.ai custom connector: needs a public https url.
  Expose the port with a tunnel and add `<tunnel url>/mcp` as the connector url:
  - `cloudflared tunnel --url http://localhost:8788`
  - or `ngrok http 8788`
- Debug: `npx @modelcontextprotocol/inspector` and point it at the url above.
