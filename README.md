# Fennark PC Bridge

A Windows-first, user-controlled local MCP bridge. This release provides a local read-only MCP server and a small local dashboard for persistent client registration.

## One-command install

Run in PowerShell:

```powershell
irm https://raw.githubusercontent.com/rutujdhodapkar/PC-MCP/main/install.ps1 | iex
```

Prerequisites: Windows 10/11, Node.js 20+, and Git for Windows. The installer clones/updates the app under `%LOCALAPPDATA%\Fennark\PCBridge`, installs dependencies, registers the MCP server with Claude Desktop and Cursor, creates a per-user logon task for the local dashboard, and opens it. Re-running the installer updates the existing configuration entry and task rather than adding duplicates.

## Dashboard

`http://127.0.0.1:4317` — bound to loopback only. Use the connection buttons to merge the Fennark MCP entry into supported local client configuration files. Existing unrelated settings are preserved.

## MCP tools

- `pc_status`
- `pc_list_processes`
- `pc_run_safe_diagnostic` (fixed allowlisted, read-only commands)

## Connection support

- Claude Desktop and Cursor can launch a local STDIO MCP process. Their local registration is persistent across restarts.
- ChatGPT cloud-hosted clients cannot reach `127.0.0.1` on the user's PC. ChatGPT support requires a deployed HTTPS MCP gateway and a secure outbound device relay. This is not included in this local release.
- A connector is configured once per AI client, not on every agent launch. The installer only merges/repairs the existing named entry.

## Security

This release is read-only. No arbitrary command execution, file modification, process killing, public listener, admin elevation, or remote control. Future remote execution must use explicit per-action authorization, device revocation, audit logs, and UAC for elevated operations.
