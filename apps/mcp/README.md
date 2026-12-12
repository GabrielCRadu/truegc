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
| `API_BASE_URL` | `http://localhost:8787` | trueGC API |

## Tools

- `list_quests()`
- `create_quest({ title, description, brand? })`
- `get_top_clips({ questId, limit = 5 })`
- `build_cut({ questId, wait = true })` waits up to ~150 s for the render
- `get_cut({ cutId })`

## Connect from Claude

- Claude Code: `claude mcp add --transport http truegc http://localhost:8788/mcp`
- Claude Desktop / claude.ai custom connector: needs a public https url.
  Expose the port with a tunnel and add `<tunnel url>/mcp` as the connector url:
  - `cloudflared tunnel --url http://localhost:8788`
  - or `ngrok http 8788`
- Debug: `npx @modelcontextprotocol/inspector` and point it at the url above.
