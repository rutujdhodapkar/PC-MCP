# Fennark PC Bridge cloud architecture

## Decisions
- Azure for Students is the target hosting subscription.
- The cloud control plane runs on Azure Container Apps.
- Azure Cosmos DB stores account, device, pairing, command, and audit documents using /pk as the partition key.
- Windows agent is Node.js/npm first; an EXE can follow after validation.
- Agents initiate outbound HTTPS only. No inbound PC listener or port forwarding.
- Commands are pending by default and require a separate authenticated owner approval.
- One Google identity can own multiple PCs.

## Implemented flow
1. Google authorization-code + PKCE sign-in creates an eight-hour signed Fennark session token.
2. The signed-in owner requests a one-time pairing code, valid for five minutes.
3. A Windows agent redeems the code and receives a per-device random credential once.
4. Agent heartbeats update device status. It polls for approved commands.
5. MCP-style tool calls can list devices, request commands, approve/reject pending commands, inspect results, and revoke devices.
6. The agent runs approved PowerShell as the logged-in Windows user, with a bounded timeout and output cap.

## Security boundaries and known limitations
- Google login is used as upstream identity. The current Fennark token is copied manually from a sign-in page; it is not yet a standard OAuth authorization server for arbitrary MCP clients.
- The current /mcp endpoint is a minimal HTTP JSON-RPC tool endpoint. Full MCP OAuth discovery, dynamic client registration, redirect/consent flow, SSE/resumable transport, and ChatGPT app registration are not implemented.
- Device credentials are hashed in Cosmos and can be revoked. There is no automated credential rotation UI yet.
- Command state changes use Cosmos ETag conditions to reduce duplicate approval/claim races. Further concurrency and failure testing is required.
- No rate-limit/WAF layer, managed identity/Key Vault integration, security audit, or comprehensive end-to-end tests yet.
- Do not expose this as a public multi-tenant service until OAuth interoperability and a security review are complete.

## Deployment
See cloud/README.md and docs/manual-env-setup.md. Azure quotas and service availability vary by region and subscription.
