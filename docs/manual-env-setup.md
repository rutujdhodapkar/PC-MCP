# Manual environment setup

## npm registry is not required
The Windows agent runs from this repository using Node.js. It does not need to be published to npmjs.com. Azure hosts the cloud service; npm is only the local package runner.

## Azure deployment
1. Install Azure CLI and Node.js 20+.
2. Run az login and select your Azure for Students subscription.
3. Check service availability and quota in the target region.
4. Run cloud/deploy.ps1 from the repository root. It provisions Cosmos DB and a Container Apps environment, builds the cloud API, and prompts for Google OAuth credentials and a session signing key.
5. Create a Google OAuth Web client and add the exact callback URL printed by the deployment script: https://YOUR_APP/auth/google/callback.

The deployment script stores Cosmos, Google client secret, and session signing key as Container App secrets. Do not put real values in .env files committed to Git.

## Google OAuth
Configure the Google OAuth consent screen and Web application client in Google Cloud Console. Add the exact redirect URI shown by the deployment script. Set the client ID and client secret when prompted. The callback URL must match exactly.

## Sign in and create a pairing code
Open https://YOUR_APP/auth/google/start, sign in, and copy the Fennark bearer token privately. The current implementation uses a manually copied eight-hour token; it is not a standard OAuth client flow for third-party MCP apps.

In PowerShell:
    $headers = @{ Authorization = "Bearer YOUR_SESSION_TOKEN" }
    $pair = Invoke-RestMethod -Method Post -Uri "https://YOUR_APP/v1/device-pair-codes" -Headers $headers
    $pair.code

## Pair a Windows agent
From the repository root:
    $env:FENNARK_GATEWAY_URL = "https://YOUR_APP"
    $env:FENNARK_PAIR_CODE = "PAIR_CODE"
    npm --prefix .\agent run pair

The pairing helper prints FENNARK_DEVICE_ID and FENNARK_DEVICE_TOKEN once. Set them manually:
    $env:FENNARK_DEVICE_ID = "DEVICE_ID"
    $env:FENNARK_DEVICE_TOKEN = "DEVICE_TOKEN"
    npm --prefix .\agent run agent

The device token is a secret. Do not paste it into chat, commit it, or put it in logs. The agent runs in the foreground and as the current Windows user. Automatic startup and secure OS credential storage are not yet implemented.

## MCP endpoint and tools
Endpoint: https://YOUR_APP/mcp
Header: Authorization: Bearer YOUR_SESSION_TOKEN
Tools: pc_list_devices, pc_request_command, pc_approve_command, pc_reject_command, pc_get_command, pc_revoke_device.

Requesting a command only creates a pending record. A separate pc_approve_command action is required before the agent can retrieve and execute it. Revoke a device to invalidate its credential.

## Production gaps
Standard MCP OAuth authorization-server support, dynamic client registration, third-party client consent/redirects, ChatGPT app registration, SSE/resumable transport, WAF/rate limits, device token rotation, automated integration/security tests, and security review remain outstanding. Do not treat this branch as a production-ready public service.
