# Fennark PC Bridge — Cloud Control Plane v0.4

## Decision record

This implementation uses the following defaults so development can proceed without a configuration interview:

- **Hosting:** Cloudflare Workers.
- **Identity:** Google OAuth 2.0 (OpenID Connect). A Google API key is not an identity credential and cannot sign users in.
- **Remote MCP:** Cloudflare Agents SDK `createMcpHandler` over Streamable HTTP, protected by OAuth 2.1 using Cloudflare Workers OAuth Provider.
- **Device relay:** Windows agents initiate outbound authenticated connections. No inbound ports or router port-forwarding.
- **Storage:** D1 for accounts/devices/audit metadata; Durable Objects for per-device live connection and command coordination; KV for OAuth provider state where required.
- **Permissions:** read-only tools by default; pre-authorized safe operations; sensitive operations require explicit approval. Admin operations are never silently elevated.

## Components

1. **Auth Worker** — Google sign-in, account identity, consent, OAuth authorization server for MCP clients.
2. **MCP Worker** — authenticated Streamable HTTP endpoint. Every tool call is scoped to the authenticated account and an owned device.
3. **Device Agent (Windows)** — enrolls with a one-time code, stores a device credential using Windows DPAPI, maintains an outbound connection, reports heartbeat/status, and executes only named policy actions.
4. **Device dashboard** — lists online/offline devices, revokes devices, manages policies, and reviews command audit events.

## Initial tool surface

- `fennark_list_devices`
- `fennark_device_status`
- `fennark_list_processes`
- `fennark_run_diagnostic` (fixed allowlist only)
- `fennark_request_action` (policy-bound, approval-gated where sensitive)

There will be no arbitrary `cmd.exe` / PowerShell execution tool in the remote MCP surface. This is intentional: a cloud-connected unrestricted administrator shell turns a compromised AI token into full control of every enrolled PC.

## Enrollment and command security

- Enrollment codes are random, single-use, short-lived, and account-bound.
- Device credentials are rotated/revocable and stored locally with DPAPI.
- Every command includes account ID, device ID, request ID, expiry, and an idempotency key.
- Agent verifies the signature, ownership, expiry, and operation policy before execution.
- Destructive or privileged actions require local user approval; Windows UAC remains the elevation boundary.
- Audit records capture actor, device, operation, outcome, and timestamp (never secrets).
- Rate limits and replay protection apply at the cloud edge.

## Required deployment configuration

The source code must not contain credentials. Configure these as Cloudflare secrets/variables after deployment:

- Google OAuth Web Client ID
- Google OAuth Web Client Secret
- Auth issuer URL
- MCP resource URL
- D1 database binding and Durable Object binding
- Device signing/encryption secrets

Google OAuth requires a **Web application OAuth client** with the exact deployed callback URI. A generic Google API key is not a substitute. Do not commit a client secret or paste it into GitHub.

## Delivery stages

1. Cloud auth + protected MCP endpoint and account-scoped device registry.
2. One-time device enrollment and Windows agent outbound relay.
3. Device dashboard, revocation, heartbeat, audit log.
4. Policy-bound actions and local approval UX.
5. ChatGPT custom MCP connector validation and end-to-end security tests.

## Current status

This branch records the chosen architecture. It is not deployed and does not yet claim live remote-device connectivity. Deployment is blocked only on OAuth client configuration and Cloudflare resource bindings/secrets; implementation and tests must be completed before enabling remote command routing.
