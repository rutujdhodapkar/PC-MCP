# Fennark PC Bridge

A Windows-first, terminal-operated MCP bridge. One local server can be registered with multiple compatible AI clients. The setup is idempotent: re-running the installer or a connection command updates the existing \`fennark-pc-bridge\` entry instead of adding duplicates.

## One-command install (CMD)

Open **Command Prompt (CMD)** and run:

\`\`\`cmd
node -e "fetch('https://raw.githubusercontent.com/rutujdhodapkar/PC-MCP/main/install.js').then(async r=>{if(!r.ok)throw Error('HTTP '+r.status);require('fs').writeFileSync('fennark-install.js',await r.text());require('./fennark-install.js')}).catch(e=>{console.error(e);process.exit(1)})"
\`\`\`

Requirements: Windows 10/11 x64 or ARM64, Node.js 20+, and Git for Windows.

The Node.js installer:
- Clones or fast-forward updates this repository under \`%LOCALAPPDATA%\\Fennark\\PCBridge\`.
- Installs Node dependencies and attempts compatible npm security fixes.
- Downloads the official OpenAI \`tunnel-client\` Windows release and verifies its SHA-256 digest against GitHub release metadata.
- Registers Claude Desktop and Cursor without overwriting unrelated MCP servers.
- Removes the old v0.2 browser-dashboard scheduled task.
- Adds the \`fennark\` command to the current user's PATH.

No browser is opened. There is no browser dashboard. The interface is a terminal menu.

## Terminal control center

Run:

\`\`\`cmd
fennark
\`\`\`

Menu options:
1. Repair/register Claude Desktop and Cursor.
2. Connect ChatGPT through OpenAI Secure MCP Tunnel.
3. Register any other MCP-compatible local client by supplying its MCP JSON config path.
4. Show connection status.

CLI commands also work directly:

\`\`\`cmd
fennark connect local
fennark connect chatgpt
fennark connect custom
fennark --version
\`\`\`

## ChatGPT connection

ChatGPT cloud clients cannot connect to a private \`127.0.0.1\` process directly. Fennark uses OpenAI's official Secure MCP Tunnel, which keeps the MCP server local and uses an outbound-only tunnel client.

Prerequisites:
- Create a tunnel in OpenAI Platform > Settings > Organization > Tunnels.
- Create a runtime API key scoped to Tunnels Read + Use.
- Ensure the tunnel is associated with the intended ChatGPT workspace and Platform organization.

Then run \`fennark\`, choose option 2, and enter the tunnel ID and runtime key. The key is requested with hidden input and is not written to Fennark settings. The tunnel ID and profile metadata are stored locally. The tunnel runs in the foreground; keep that terminal open while ChatGPT needs the PC.

Create the ChatGPT connector **once**: Plugins > + > Add custom MCP server > Connection: Tunnel > enter the same tunnel ID. Complete the risk review and install the connector. Future Fennark runs reuse the existing tunnel profile; you do not add the connector again. ChatGPT custom MCP access remains subject to account/workspace eligibility and permissions.

Official setup guide: https://developers.openai.com/api/docs/guides/secure-mcp-tunnels

## Other MCP clients

Claude Desktop and Cursor use local STDIO MCP configuration. For another MCP-compatible desktop client that supports the standard \`mcpServers\` JSON shape, choose option 3 and enter its config file path. The updater changes only the \`fennark-pc-bridge\` entry and preserves other entries.

## Tools currently exposed

- \`pc_status\`: local machine details.
- \`pc_list_processes\`: process listing.
- \`pc_run_safe_diagnostic\`: exact allowlisted, read-only Windows diagnostics.

## Security boundary

This release is read-only. It does not expose arbitrary shell execution, file writes, process termination, public network listeners, or silent administrator access. The ChatGPT tunnel uses the official OpenAI tunnel client; Fennark does not implement its own tunnel protocol. Never paste an admin key into the runtime-key prompt.
