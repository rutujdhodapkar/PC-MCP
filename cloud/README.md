# Fennark PC Bridge — cloud implementation

Azure-hosted control plane plus an outbound-only Windows Node.js agent.

## Implemented in this branch

- Google sign-in using authorization code + PKCE, with verified Google user profile.
- Fennark bearer session token (8-hour expiry).
- One account can pair multiple Windows PCs using short-lived one-time pairing codes.
- Per-device random credential; only its SHA-256 hash is stored in Cosmos DB.
- Heartbeats and online/offline status.
- HTTP JSON-RPC endpoint at POST /mcp with tools to list devices, request commands, approve/reject commands, and retrieve results.
- Commands remain pending until explicit owner approval.
- Windows agent polls over outbound HTTPS and runs approved PowerShell as the current user, with timeout/output caps.
- Azure Bicep baseline and deployment helper.

## Important integration boundary

The /mcp endpoint currently uses a manually copied Fennark bearer token obtained from Google sign-in. It is a minimal HTTP JSON-RPC/MCP tool endpoint, not a complete interoperable OAuth authorization server. Standard MCP OAuth discovery, dynamic client registration, consent/redirect handling for third-party clients, SSE/resumable transport, and ChatGPT app registration remain to be completed before claiming one-click ChatGPT compatibility. Do not expose this as a public multi-tenant service until that work and a security review are complete.

## Deploy to Azure

Use an Azure for Students subscription, install Azure CLI, and run:
    az login
    az account list -o table
    az account set --subscription "<subscription-id>"
    .\cloud\deploy.ps1 -ResourceGroup "fennark-rg" -Location "centralindia" -CosmosAccountName "<globally-unique-cosmos-name>"

The script builds/deploys the cloud folder to Container Apps, prompts for Google OAuth credentials and the session signing key, and stores secrets as Container App secrets. The Google OAuth Web client must allow the printed callback URL. Azure student quotas and regional service availability can block provisioning.

## Pair a Windows PC

1. Sign in at https://YOUR_APP/auth/google/start; copy the returned bearer token privately.
2. Request a one-time pairing code:
    $headers = @{ Authorization = "Bearer YOUR_SESSION_TOKEN" }
    $pair = Invoke-RestMethod -Method Post -Uri "https://YOUR_APP/v1/device-pair-codes" -Headers $headers
    $pair.code
3. In the repository root, set the gateway and one-time code manually:
    $env:FENNARK_GATEWAY_URL = "https://YOUR_APP"
    $env:FENNARK_PAIR_CODE = "CODE_FROM_STEP_2"
    npm --prefix .\agent run pair
4. Pairing prints the device ID and secret once. Set them manually:
    $env:FENNARK_DEVICE_ID = "DEVICE_ID"
    $env:FENNARK_DEVICE_TOKEN = "DEVICE_TOKEN"
    npm --prefix .\agent run agent

Keep these secrets private. The agent has no inbound listener and runs under the logged-in user. It does not auto-start yet.

## MCP endpoint

- URL: https://YOUR_APP/mcp
- Authentication: Authorization: Bearer YOUR_FENNARK_SESSION_TOKEN
- Tools: pc_list_devices, pc_request_command, pc_approve_command, pc_reject_command, pc_get_command.

A command request does not execute. Call pc_approve_command as a separate action. The agent only receives approved commands.

## Validation

GitHub Actions checks JavaScript syntax on push and pull request. Before production, add end-to-end Cosmos tests, concurrency/race tests, OAuth security tests, rate limiting, device revocation UI/API, token rotation, retention controls, and an independent security review.
