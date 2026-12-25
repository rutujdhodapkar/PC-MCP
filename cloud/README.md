# Fennark PC Bridge

Azure-hosted remote PC control plane with a Windows Node.js agent. The agent opens outbound HTTPS connections only and does not expose a listening port on your PC.

## Cloud capabilities

- Google identity sign-in (upstream OIDC).
- OAuth 2.0 authorization code flow with PKCE S256 for public MCP clients.
- Dynamic public client registration, authorization-server and protected-resource metadata, user consent, one-hour bearer tokens, and token revocation.
- One owner can pair multiple PCs using five-minute one-time codes.
- Per-device 256-bit credentials, stored as SHA-256 hashes.
- Heartbeats, device listing and revocation.
- MCP JSON-RPC tools: pc_list_devices, pc_request_command, pc_approve_command, pc_reject_command, pc_get_command, pc_revoke_device.
- Commands remain pending until separately approved. The Windows agent runs approved PowerShell as the signed-in user, never silently as SYSTEM.
- Bounded command timeouts and output.

## Deploy to Azure for Students

Prerequisites: Azure for Students subscription, Azure CLI, Node.js 20+, and a Google OAuth Web client.

From the repository root:
```powershell
az login
az account list -o table
az account set --subscription "<subscription-id>"
.\cloud\deploy.ps1 -ResourceGroup "fennark-rg" -Location "centralindia" -CosmosAccountName "<globally-unique-cosmos-name>"
```
The script provisions Cosmos DB and Container Apps, builds the cloud Dockerfile, prompts for Google OAuth client ID/secret and a session signing key, then stores sensitive values as Container App secrets. The Google OAuth Web client must have the callback URI printed by the script. Student subscription quotas and regional availability may prevent provisioning.

After deployment verify:
```powershell
Invoke-RestMethod https://YOUR_APP/healthz
Invoke-RestMethod https://YOUR_APP/.well-known/oauth-authorization-server
Invoke-RestMethod https://YOUR_APP/.well-known/oauth-protected-resource
```

## Pair a Windows PC

1. Open `https://YOUR_APP/auth/google/start` and sign in.
2. The current pairing bootstrap requires an owner session bearer token. Use the sign-in token only for the pairing-code request:
```powershell
$headers = @{ Authorization = "Bearer YOUR_SESSION_TOKEN" }
$pair = Invoke-RestMethod -Method Post -Uri "https://YOUR_APP/v1/device-pair-codes" -Headers $headers
$pair.code
```
3. In a PowerShell terminal at the repository root:
```powershell
$env:FENNARK_GATEWAY_URL = "https://YOUR_APP"
$env:FENNARK_PAIR_CODE = "PAIR_CODE"
npm --prefix .\agent run pair
```
4. Copy the one-time device ID/token into the agent installer:
```powershell
npm --prefix .\agent run install
```
The installer encrypts credentials with Windows DPAPI for the current Windows user and creates a limited-privilege Scheduled Task at user logon. It does not require administrator privileges. Remove it with:
```powershell
npm --prefix .\agent run uninstall
```

## MCP client setup

- MCP URL: `https://YOUR_APP/mcp`
- Authorization server: `https://YOUR_APP`
- Discovery: `/.well-known/oauth-authorization-server`
- Protected resource: `/.well-known/oauth-protected-resource`

See [OAuth and ChatGPT setup](../docs/oauth-chatgpt-setup.md). The OAuth server and MCP endpoint are implemented in this branch, but ChatGPT app registration must still be performed in the ChatGPT developer interface and verified against the deployed service. The repository cannot register an app in your ChatGPT workspace or complete Google/Azure consent on your behalf.

## Development and tests

```powershell
cd cloud
npm install
npm test
npm run check
cd ..\agent
npm test
npm run check
```
GitHub Actions runs cloud and agent tests on Node 20 and 22.

## Production validation still required

- Deploy into your actual Azure subscription and verify regional quotas/costs.
- Run live OAuth interoperability tests with the intended MCP client and ChatGPT app registration.
- Pair and test each actual Windows PC.
- Run concurrency, abuse/rate-limit, failure-recovery and independent security testing before public multi-tenant use.

Never commit environment keys, OAuth secrets, session signing keys or device tokens. Keep them in Azure Container App secrets or the Windows DPAPI credential store.
