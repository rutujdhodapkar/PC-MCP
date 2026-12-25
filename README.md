# Fennark PC Bridge

Local-only MCP bridge for exactly one Windows PC. No account, cloud backend, OAuth, tunnel, remote listener, or background service.

## Install
```powershell
irm https://raw.githubusercontent.com/rutujdhodapkar/PC-MCP/main/install.ps1 | iex
```

## Start
```powershell
fennark start
```
Approve UAC. Navigate the interactive menu with arrow keys and Enter.

### ChatGPT Desktop — automatic setup
Choose **Connect ChatGPT Desktop automatically**. Fennark safely updates `%USERPROFILE%\.codex\config.toml`, preserving unrelated settings and backing up the previous file. ChatGPT Desktop, Codex CLI, and Codex IDE share this MCP config.

Fennark attempts to launch ChatGPT Desktop. If it was already running, open **Settings → MCP servers → Restart**. In a chat, type `/mcp` to confirm Fennark is connected.

Official guide: https://learn.chatgpt.com/docs/extend/mcp

### Other MCP clients
Choose **Connect another MCP client** to display the generic STDIO configuration. Other clients have different configuration locations, so their setup is client-specific.

## Session controls
- One active session per PC.
- MCP tools require a live session heartbeat.
- Choose STOP or run `fennark stop` to revoke access.
- Windows restart ends the session; start and reconnect again.
- No network listener; local STDIO only.
- UAC authorizes the manager, not AI commands. Commands run as the MCP client user, not silently as administrator.

## Commands
- `fennark start` — UAC and interactive menu.
- `fennark stop` — stop session.
- `fennark status` — show state.
- `fennark connect --manual` — generic MCP config.

Tools: `pc_status`, `pc_list_processes`, `pc_run_safe_diagnostic`, `pc_terminal_run`.
