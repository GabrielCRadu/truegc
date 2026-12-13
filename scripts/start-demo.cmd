@echo off
rem Starts what the phone app needs: the API, and the MCP server for Claude.
rem Each gets its own window. Close a window to stop it.
cd /d "%~dp0.."
start "trUeGC API" cmd /k pnpm --filter @truegc/api start
start "trUeGC MCP" cmd /k pnpm --filter @truegc/mcp start
