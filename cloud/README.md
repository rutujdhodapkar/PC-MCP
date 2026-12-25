# Fennark PC Bridge — Azure cloud MVP

This directory is the first cloud-control-plane implementation track. It does not replace the existing local STDIO bridge yet.

## Selected architecture

- Azure Container Apps: HTTPS control-plane/API and, in the next milestone, remote MCP Streamable HTTP endpoint.
- Azure Cosmos DB for NoSQL: device registry, heartbeats, and command records.
- Google OpenID Connect: human identity. The production OAuth authorization-code flow and ChatGPT-compatible OAuth discovery are a separate required milestone.
- Windows Node.js agent: outbound HTTPS polling only; no inbound listener.
- Command policy: commands are queued as **pending** and cannot execute until an authenticated user explicitly approves them.

## Current implementation boundary

The first commit establishes the cloud deployment shape and Windows agent contract. It is not a production-ready public plugin yet. In particular, do not publish a gateway until Google OAuth, account/device ownership, token rotation, rate limits, audit retention, and MCP OAuth interoperability are completed and tested.

## Device agent configuration

The agent expects:
- `FENNARK_GATEWAY_URL`: HTTPS base URL of the deployed API.
- `FENNARK_DEVICE_ID`: device ID issued during pairing.
- `FENNARK_DEVICE_TOKEN`: per-device secret. Store it in the user's protected local configuration; never commit it or print it.

Run:
```powershell
$env:FENNARK_GATEWAY_URL = "https://YOUR-APP.azurecontainerapps.io"
$env:FENNARK_DEVICE_ID = "device-id"
$env:FENNARK_DEVICE_TOKEN = "device-secret"
npm run agent
```

The agent reports a heartbeat and polls for approved work. It rejects malformed messages, executes PowerShell as the logged-in user, applies a hard timeout/output cap, and returns results over HTTPS.

## Azure provisioning

The Bicep template creates the baseline Container Apps environment, Cosmos DB account/database/container, and Log Analytics workspace. It deliberately does not create Google OAuth credentials or put secrets in source control. Configure secrets through Azure Key Vault / Container Apps secret references before deployment.

## Next milestones

1. Google OAuth authorization-code flow, account linking, device pairing, revocation, and refresh-token handling.
2. MCP Streamable HTTP endpoint with OAuth authorization server metadata compatible with supported ChatGPT clients.
3. Cosmos-backed MCP tools: list devices, inspect status, request command, approve/reject command, fetch result.
4. Hardened command approval UI, replay protection, per-device identity, audit trail, and integration tests.
5. Windows installer and auto-start lifecycle after the npm agent is validated.

Never expose a PC inbound port. Never run the agent as SYSTEM by default. Never treat UAC as approval for arbitrary remote commands.
