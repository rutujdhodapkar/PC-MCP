param(
  [Parameter(Mandatory=$true)][string]$ResourceGroup,
  [Parameter(Mandatory=$true)][string]$Location,
  [Parameter(Mandatory=$true)][string]$CosmosAccountName,
  [Parameter(Mandatory=$true)][string]$AppName = "fennark-pc-bridge"
)
$ErrorActionPreference = "Stop"
if (-not (Get-Command az -ErrorAction SilentlyContinue)) { throw "Install Azure CLI first: https://learn.microsoft.com/cli/azure/install-azure-cli" }
az account show | Out-Null
if ($LASTEXITCODE -ne 0) { throw "Run az login and select your Azure for Students subscription first." }
az group create --name $ResourceGroup --location $Location | Out-Null
if ($LASTEXITCODE -ne 0) { throw "Could not create resource group. Check student subscription quota and provider registration." }

$infra = Join-Path $PSScriptRoot "infra/main.bicep"
az deployment group create --resource-group $ResourceGroup --template-file $infra --parameters cosmosAccountName=$CosmosAccountName
if ($LASTEXITCODE -ne 0) { throw "Bicep deployment failed. Review Azure quota and deployment errors." }

Write-Host "Infrastructure created. Configure secrets manually; this script never writes credentials into source control." -ForegroundColor Green
Write-Host "Retrieve Cosmos endpoint: az cosmosdb show -g $ResourceGroup -n $CosmosAccountName --query documentEndpoint -o tsv"
Write-Host "Retrieve Cosmos key:      az cosmosdb keys list -g $ResourceGroup -n $CosmosAccountName --type keys --query primaryMasterKey -o tsv"
Write-Host "Set COSMOS_ENDPOINT and COSMOS_KEY as Container App secrets/environment variables before deploying the container."
Write-Host "NOTE: The current API scaffold is not production-ready and does not yet implement Google OAuth, device pairing, command approval endpoints, or remote MCP."
