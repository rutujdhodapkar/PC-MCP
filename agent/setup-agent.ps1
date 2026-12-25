param(
  [Parameter(Mandatory=$true)][string]$GatewayUrl,
  [Parameter(Mandatory=$true)][string]$DeviceId,
  [Parameter(Mandatory=$true)][string]$DeviceToken
)
$ErrorActionPreference = "Stop"
if (-not $GatewayUrl.StartsWith("https://")) { throw "GatewayUrl must use HTTPS." }
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw "Install Node.js 20+ first." }
$env:FENNARK_GATEWAY_URL = $GatewayUrl.TrimEnd("/")
$env:FENNARK_DEVICE_ID = $DeviceId
$env:FENNARK_DEVICE_TOKEN = $DeviceToken
Write-Host "Starting Fennark agent in foreground. Credentials are not written to disk by this script." -ForegroundColor Cyan
node (Join-Path $PSScriptRoot "src/agent.js")
