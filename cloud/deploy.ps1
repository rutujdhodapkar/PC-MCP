param(
 [Parameter(Mandatory=$true)][string]$ResourceGroup,
 [Parameter(Mandatory=$true)][string]$Location,
 [Parameter(Mandatory=$true)][string]$CosmosAccountName,
 [string]$AppName = "fennark-pc-bridge"
)
$ErrorActionPreference="Stop"
if(-not (Get-Command az -ErrorAction SilentlyContinue)){throw "Install Azure CLI first."}
az account show | Out-Null
if($LASTEXITCODE -ne 0){throw "Run az login and select Azure for Students."}
function Read-SecretText([string]$Prompt){$s=Read-Host $Prompt -AsSecureString;$p=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($s);try{[Runtime.InteropServices.Marshal]::PtrToStringBSTR($p)}finally{[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p)}}
az extension add --name containerapp --upgrade | Out-Null
az provider register --namespace Microsoft.App | Out-Null
az provider register --namespace Microsoft.OperationalInsights | Out-Null
az provider register --namespace Microsoft.DocumentDB | Out-Null
az group create --name $ResourceGroup --location $Location | Out-Null
if($LASTEXITCODE -ne 0){throw "Resource group creation failed."}
$infra=Join-Path $PSScriptRoot "infra/main.bicep"
az deployment group create --resource-group $ResourceGroup --template-file $infra --parameters cosmosAccountName=$CosmosAccountName appName=$AppName | Out-Null
if($LASTEXITCODE -ne 0){throw "Bicep deployment failed. Check Azure student quota and region support."}
$cosmosEndpoint=az cosmosdb show -g $ResourceGroup -n $CosmosAccountName --query documentEndpoint -o tsv
$cosmosKey=az cosmosdb keys list -g $ResourceGroup -n $CosmosAccountName --type keys --query primaryMasterKey -o tsv
$environment="$AppName-env"
az containerapp up --name $AppName --resource-group $ResourceGroup --location $Location --environment $environment --source (Join-Path $PSScriptRoot ".") --ingress external --target-port 8080 --env-vars "COSMOS_ENDPOINT=$cosmosEndpoint" "COSMOS_DATABASE=fennark" "COSMOS_CONTAINER=devices" "COSMOS_KEY=bootstrap-placeholder" "FENNARK_SESSION_SIGNING_KEY=bootstrap-session-key-replace-after-deploy-1234567890"
if($LASTEXITCODE -ne 0){throw "Container App build/deployment failed."}
$fqdn=az containerapp show -g $ResourceGroup -n $AppName --query properties.configuration.ingress.fqdn -o tsv
$base="https://$fqdn"
Write-Host "Create a Google OAuth Web client and add this exact redirect URI:" -ForegroundColor Cyan
Write-Host "$base/auth/google/callback"
$googleId=Read-Host "Google OAuth Client ID"
$googleSecret=Read-SecretText "Google OAuth Client Secret"
$sessionKey=Read-SecretText "FENNARK_SESSION_SIGNING_KEY (minimum 32 characters)"
if($sessionKey.Length -lt 32){throw "Session signing key must be at least 32 characters."}
$secrets=@("cosmos-key=$cosmosKey","google-client-secret=$googleSecret","session-signing-key=$sessionKey")
az containerapp secret set -g $ResourceGroup -n $AppName --secrets $secrets | Out-Null
az containerapp update -g $ResourceGroup -n $AppName --set-env-vars "COSMOS_KEY=secretref:cosmos-key" "GOOGLE_CLIENT_ID=$googleId" "GOOGLE_CLIENT_SECRET=secretref:google-client-secret" "GOOGLE_REDIRECT_URI=$base/auth/google/callback" "FENNARK_SESSION_SIGNING_KEY=secretref:session-signing-key" "FENNARK_PUBLIC_BASE_URL=$base" | Out-Null
if($LASTEXITCODE -ne 0){throw "Container App secret/environment update failed."}
Write-Host "Deployment submitted. Check $base/healthz" -ForegroundColor Green
Write-Host "Google sign-in: $base/auth/google/start"
Write-Host "MCP currently uses a manually copied bearer token; standard third-party MCP OAuth is not implemented yet."
