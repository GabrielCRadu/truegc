import { createHttpServer, listen } from "./server.ts";

// MCP server for trueGC over Streamable HTTP. Wraps the HTTP API.

const port = Number(process.env.MCP_PORT || 8788);
const apiBaseUrl = process.env.API_BASE_URL || "http://localhost:8787";

const server = createHttpServer({ apiBaseUrl });
const actual = await listen(server, port);
console.log(`truegc mcp listening on http://localhost:${actual}/mcp (api ${apiBaseUrl})`);
