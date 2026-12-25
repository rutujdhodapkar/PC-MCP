# Fennark PC Bridge

A local, single-PC, agent-agnostic MCP server for Windows. It uses standard MCP over stdio; connect it to any compatible MCP client without creating a Fennark account or using a cloud service.

## Install

Open PowerShell:

```powershell
irm https://raw.githubusercontent.com/rutujdhodapkar/PC-MCP/main/install.ps1 | iex
```

Requirements: Windows 10/11, Node.js 20+, and Git for Windows.

The installer updates the local repository under `%LOCALAPPDATA%\Fennark\PCBridge`, installs dependencies, and does not modify any AI client's configuration.

## Connect any MCP-compatible client

Run:

```powershell
fennark connect --manual
```

Copy the generated standard MCP server entry into the configuration of your chosen client. The server uses local stdio; there is no cloud relay, account, OAuth, tunnel, or agent-specific integration.

## Run and inspect

```powershell
fennark start
fennark status
```

## MCP tools

- `pc_status` — basic local machine information.
- `pc_list_processes` — list running processes.
- `pc_run_safe_diagnostic` — run a small set of allowlisted read-only diagnostics.
- `pc_terminal_run` — execute PowerShell commands as the current Windows user, with an optional working directory and a timeout of up to 120 seconds.

## Terminal access and security

`pc_terminal_run` is intentionally powerful. It can change or delete files, install software, alter Windows settings, and access resources available to the current Windows account. It runs locally, non-interactively, and does not automatically request administrator elevation. Windows/UAC permissions still apply.

Only connect a trusted MCP client. Review commands before approving them in your AI client where possible. Do not expose this local server through an unauthenticated network listener. Fennark does not implement a separate security boundary around commands issued by a client that you have already authorized to connect.

Output is capped at 30,000 characters and each command has a configurable timeout (1–120 seconds). Long-running interactive terminal sessions are not supported in this version.
