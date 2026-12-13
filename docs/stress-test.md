# Stress test (2026-12-13)

Run: `pnpm --filter @truegc/api stress`. A throwaway API over real HTTP with a
memory store, placeholder analysis and a fake renderer; nothing live.

## Held

60 clips sent at once; one clip confirmed 10 times (analysed once); nonsense
requests (4xx, never 500); render and approve clicked repeatedly; 4 Resolve
exports at once.

## Failed, now fixed

| Found | Fix |
|---|---|
| any size of request body accepted | 1 MB limit on JSON |
| a clip declared as text/html accepted | only video types |
| 8 clicks on "build video" made 8 drafts | one draft |

## Still weak

- **No authentication on the API**: anyone on the network can change or delete
  data. Must be fixed before it goes to the cloud.
- The API does not limit sign-in codes itself; Supabase does.
- More than about 200 new connections in the same instant are refused by
  Windows on the laptop.

## Not tested yet

The phone on a really bad network, the camera, the web app, MCP, real
Supabase, real Gemini quota, and rendering under load.
