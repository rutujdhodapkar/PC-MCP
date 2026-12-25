# Fennark PC Bridge cloud migration

## Decision record

- Cloud: Azure, targeting Azure for Students eligibility and quotas.
- Windows agent: Node.js/npm first; package as an EXE only after behavior is validated.
- Execution: approval-gated. A requested command must remain pending until a distinct approval action authorizes it.
- Device connectivity: agent initiates outbound HTTPS; no inbound ports or public PC listener.
- Identity: one Google identity can own multiple devices.

## Components

1. Google OIDC identity and Fennark account mapping.
2. Azure Container Apps HTTPS API and MCP Streamable HTTP gateway.
3. Azure Cosmos DB device/command registry.
4. Windows npm agent with heartbeat and outbound command polling.
5. Approval and audit workflow.

## Trust boundaries

Google authentication proves the human identity; it does not itself authorize a device command. Each device has a unique revocable credential. A command request is stored as pending. The approval endpoint must authenticate the owner, verify ownership and expiry, atomically transition pending to approved, and record the approver before the agent can retrieve it. Device agents execute as the signed-in Windows user, never SYSTEM by default.

## Current status

The `cloud/` API and `agent/` process are initial scaffolding. The API currently supports device-authenticated heartbeats, approved-command polling, and result submission. Device pairing, user authentication, command creation/approval, and remote MCP OAuth are not yet implemented. Therefore this is not yet safe to deploy as a user-facing service or connect to ChatGPT.
