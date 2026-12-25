# Fennark PC Bridge

A Windows-first, local-only MCP bridge for exactly one PC at a time. No Fennark account, cloud backend, database, OAuth, tunnel, remote listener, or background service.

## Install

```powershell
irm https://raw.githubusercontent.com/rutujdhodapkar/PC-MCP/main/install.ps1 | iex
```

Requirements: Windows 10/11, Node.js 20+, and Git for Windows.

## Start a temporary access session

```powershell
fennark start
```

Windows UAC asks for administrator authorization before opening the Fennark session manager. Keep that manager window running while agents need PC access. It offers ChatGPT Desktop and generic MCP connection instructions.

- Only one session can run on this PC.
- MCP tools are available only while the session heartbeat is valid.
- `fennark stop`, choosing Stop in the manager, closing the manager, or ending the manager process revokes access.
- After Windows restarts, no session is restored. Run `fennark start` and reconnect/restart the MCP client.
- There is no TCP/HTTP listener. The MCP transport is local stdio.

**Privilege boundary:** UAC authorizes the session manager, not arbitrary AI commands. MCP commands run as the Windows account that launched the MCP client and are not silently elevated. This avoids granting every connected agent administrator privileges.

## Connect a client

Run `fennark connect --manual` during an active session and add the emitted `mcpServers` entry to an MCP-compatible client. The client launches the local stdio adapter. If the session is stopped, tool discovery/calls fail closed; restart the session and reconnect the client.

The session dashboard includes a ChatGPT Desktop option. ChatGPT Desktop supports local MCP apps/plugins where available. ChatGPT web/mobile cannot directly connect to a local stdio process; do not use a public tunnel if the requirement is local-only. See [OpenAI's local plugin guidance](https://help.openai.com/en/articles/20001256-plugins-in-chatgpt) and [custom MCP connection requirements](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt).

## Commands

- `fennark start` — UAC prompt and interactive session manager.
- `fennark stop` — request session shutdown and revoke access.
- `fennark connect --manual` — print standard local MCP configuration.
- `fennark status` — inspect installation and session state.

## Tools

- `pc_status`
- `pc_list_processes`
- `pc_run_safe_diagnostic`
- `pc_terminal_run` — unrestricted PowerShell as the MCP client user, with a 1–120 second timeout.

Terminal access is powerful. Only connect trusted agents and review actions. There is no remote listener or network exposure.
