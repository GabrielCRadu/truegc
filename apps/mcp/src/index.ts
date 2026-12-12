import { createHttpServer, listen } from "./server.ts";

// MCP server for trueGC over Streamable HTTP. Wraps the HTTP API.

const port = Number(process.env.MCP_PORT || 8788);
const apiBaseUrl = process.env.API_BASE_URL || "http://localhost:8787";
// Only for links shown to the user (watch urls); must be reachable from where Claude runs.
const publicApiBaseUrl = process.env.PUBLIC_API_BASE_URL || apiBaseUrl;

const server = createHttpServer({ apiBaseUrl, publicApiBaseUrl });
const actual = await listen(server, port);
console.log(
  `truegc mcp listening on http://localhost:${actual}/mcp (api ${apiBaseUrl}, public links ${publicApiBaseUrl})`,
);
