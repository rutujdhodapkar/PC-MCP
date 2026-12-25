# OAuth and ChatGPT MCP client setup

## OAuth endpoints implemented

- Authorization server metadata: `/.well-known/oauth-authorization-server`
- Protected resource metadata: `/.well-known/oauth-protected-resource`
- Dynamic public-client registration: `POST /oauth/register`
- Authorization code + PKCE S256: `GET /oauth/authorize`
- Google upstream login: `/auth/google/start` and callback
- User consent: `/oauth/consent`
- Token exchange: `POST /oauth/token`
- Token revocation endpoint: `POST /oauth/revoke`
- MCP resource: `POST /mcp`

Clients are public clients and must use PKCE. Redirect URIs must be HTTPS, or loopback HTTP for local development. Fennark access tokens are short-lived (one hour). Scope grants are restricted to pc:read, pc:command, and pc:admin. The user must separately approve every remote PowerShell command even when a client has pc:command.

## ChatGPT setup

Once deployed on a stable HTTPS domain:
1. Confirm the OAuth metadata and protected-resource metadata endpoints return valid JSON.
2. In the ChatGPT developer/app creation interface available to your account, create a remote MCP app/connector and enter the MCP endpoint `https://YOUR_DOMAIN/mcp`.
3. Select OAuth authentication and use the authorization server issuer `https://YOUR_DOMAIN`.
4. Ensure the OAuth client uses dynamic registration and PKCE S256. The service currently supports public clients with registered redirect URIs.
5. Complete Google login and Fennark consent in the browser.
6. Test `pc_list_devices` before enabling command tools.

ChatGPT app creation and verification must be completed in the user's ChatGPT developer interface; the repository cannot register an app into a user's ChatGPT workspace by itself. Do not claim a connector is available until that external registration and live OAuth handshake have succeeded.

## Security note

This implementation is an initial OAuth authorization server and needs interoperability tests against the exact MCP client and an independent security review before public multi-tenant use. OAuth token revocation stores a token-hash deny record checked on authenticated MCP requests. The current rate limiter is in-memory and per Container App replica; add a shared distributed limiter (for example, a managed cache) before public multi-replica exposure.
