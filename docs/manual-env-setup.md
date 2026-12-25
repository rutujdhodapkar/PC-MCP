# Manual environment setup

## Do we need to publish an npm package?

No. The Windows agent can run directly from this GitHub repository with Node.js. You do not need to publish it to npmjs.com. The cloud API is deployed to Azure Container Apps; it is not hosted on the npm registry. Publishing a package can be considered later for versioned installation, but it is not a hosting requirement.

## Azure for Students

1. Install Azure CLI and sign in with `az login`.
2. Select the Azure for Students subscription in the portal or with `az account set --subscription <subscription-id>`.
3. Check student subscription quotas for the chosen region. Availability of Container Apps, Cosmos DB serverless, and related services depends on subscription eligibility and regional quota.
4. Run `cloud/deploy.ps1` with a resource group, region, and globally unique Cosmos account name.
5. Set Cosmos credentials as Azure Container App secrets. Never commit them to GitHub or put them in an image.

Example manual commands (replace placeholders):
```powershell
az account list -o table
az account set --subscription "<subscription-id>"
az cosmosdb show -g "<resource-group>" -n "<cosmos-account>" --query documentEndpoint -o tsv
az cosmosdb keys list -g "<resource-group>" -n "<cosmos-account>" --type keys --query primaryMasterKey -o tsv
```

The API container expects `COSMOS_ENDPOINT` and `COSMOS_KEY`. Add them with Azure Container Apps secret configuration; do not use a checked-in .env file in production.

## Windows agent

The agent currently runs in the foreground for development. It needs Node.js 20+ and these environment variables:
- `FENNARK_GATEWAY_URL` (HTTPS only)
- `FENNARK_DEVICE_ID`
- `FENNARK_DEVICE_TOKEN`

Example:
```powershell
$env:FENNARK_GATEWAY_URL = "https://YOUR-APP.azurecontainerapps.io"
$env:FENNARK_DEVICE_ID = "device-id"
$env:FENNARK_DEVICE_TOKEN = "device-token"
npm --prefix .\agent run agent
```

Do not create a scheduled task or auto-start service until device pairing, revocation, command approval, and secure credential storage are implemented.

## Current limitation

The cloud API in this branch is an early transport scaffold. It is not a complete plugin and must not be exposed to untrusted users. Google OAuth, account/device ownership, authenticated command creation and approval, a remote MCP Streamable HTTP endpoint, replay-safe command claiming, and automated tests remain required.
