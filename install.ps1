$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$Repo = 'https://github.com/rutujdhodapkar/PC-MCP.git'
$InstallDir = Join-Path $env:LOCALAPPDATA 'Fennark\PCBridge'
$BinDir = Join-Path $env:LOCALAPPDATA 'Fennark\bin'

Write-Host ''
Write-Host '[FENNARK] Checking prerequisites...' -ForegroundColor Cyan
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { throw 'Node.js 20+ is required. Install from https://nodejs.org/ and rerun.' }
$Major = [int]((& node --version).TrimStart('v').Split('.')[0])
if ($Major -lt 20) { throw 'Node.js 20 or newer is required.' }
if (-not (Get-Command git -ErrorAction SilentlyContinue)) { throw 'Git for Windows is required. Install Git and rerun.' }

Write-Host '[FENNARK] Updating application...' -ForegroundColor Cyan
if (Test-Path (Join-Path $InstallDir '.git')) {
  git -C $InstallDir pull --ff-only
  if ($LASTEXITCODE -ne 0) { throw 'Git update failed. Resolve local changes before rerunning.' }
} else {
  New-Item -ItemType Directory -Force -Path (Split-Path $InstallDir) | Out-Null
  if (Test-Path $InstallDir) { throw "Install directory exists but is not a Git clone: $InstallDir" }
  git clone $Repo $InstallDir
  if ($LASTEXITCODE -ne 0) { throw 'Git clone failed.' }
}

Write-Host '[FENNARK] Installing Node dependencies...' -ForegroundColor Cyan
Push-Location $InstallDir
try {
  npm install --omit=dev
  if ($LASTEXITCODE -ne 0) { throw 'npm install failed.' }

  Write-Host '[FENNARK] Applying compatible security updates...' -ForegroundColor Cyan
  npm audit fix --omit=dev
  npm audit --omit=dev
  if ($LASTEXITCODE -ne 0) {
    Write-Warning 'npm still reports advisories. Review with: npm audit'
  }

  Write-Host '[FENNARK] Installing official OpenAI Secure MCP Tunnel client...' -ForegroundColor Cyan
  $ToolsDir = Join-Path $InstallDir 'tools'
  New-Item -ItemType Directory -Force -Path $ToolsDir | Out-Null
  $Arch = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') { 'arm64' } else { 'amd64' }
  $Release = Invoke-RestMethod -Uri 'https://api.github.com/repos/openai/tunnel-client/releases/latest' -Headers @{ 'Accept'='application/vnd.github+json'; 'User-Agent'='Fennark-PC-Bridge' }
  $Asset = $Release.assets | Where-Object { $_.name -match "^tunnel-client-v.*-windows-$Arch\.zip$" } | Select-Object -First 1
  if (-not $Asset) { throw "No official tunnel-client Windows $Arch release asset was found." }
  $TempDir = Join-Path $env:TEMP ('fennark-tunnel-' + [guid]::NewGuid().ToString('N'))
  New-Item -ItemType Directory -Force -Path $TempDir | Out-Null
  try {
    $Zip = Join-Path $TempDir $Asset.name
    Invoke-WebRequest -Uri $Asset.browser_download_url -OutFile $Zip -UseBasicParsing
    $Actual = (Get-FileHash -Path $Zip -Algorithm SHA256).Hash.ToLowerInvariant()
    $Expected = ([string]$Asset.digest -replace '^sha256:','').ToLowerInvariant()
    if (-not $Expected -or $Actual -ne $Expected) { throw 'OpenAI tunnel-client checksum verification failed. The archive was rejected.' }
    Expand-Archive -Path $Zip -DestinationPath (Join-Path $TempDir 'unpacked') -Force
    $Exe = Get-ChildItem -Path (Join-Path $TempDir 'unpacked') -Filter 'tunnel-client.exe' -Recurse | Select-Object -First 1
    if (-not $Exe) { throw 'tunnel-client.exe was not found in the verified release archive.' }
    Copy-Item $Exe.FullName (Join-Path $ToolsDir 'tunnel-client.exe') -Force
    Write-Host ("  Installed and SHA-256 verified: " + $Release.tag_name) -ForegroundColor Green
  } finally { Remove-Item $TempDir -Recurse -Force -ErrorAction SilentlyContinue }

  Write-Host '[FENNARK] Registering local MCP clients (safe to rerun)...' -ForegroundColor Cyan
  npm run install:clients
  if ($LASTEXITCODE -ne 0) { throw 'Local MCP client registration failed.' }

  # Stop and remove the old browser dashboard task/process created by v0.2.
  Stop-ScheduledTask -TaskName 'FennarkPCBridgeDashboard' -ErrorAction SilentlyContinue
  Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" -ErrorAction SilentlyContinue | Where-Object { $_.CommandLine -like '*src\\dashboard.js*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  Unregister-ScheduledTask -TaskName 'FennarkPCBridgeDashboard' -Confirm:$false -ErrorAction SilentlyContinue

  New-Item -ItemType Directory -Force -Path $BinDir | Out-Null
  $Shim = Join-Path $BinDir 'fennark.cmd'
  Set-Content -Path $Shim -Encoding ASCII -Value (@('@echo off', 'node "' + $InstallDir + '\src\cli.js" %*') -join [Environment]::NewLine)
  $UserPath = [Environment]::GetEnvironmentVariable('Path','User')
  $PathParts = @($UserPath -split ';' | Where-Object { $_ })
  if ($PathParts -notcontains $BinDir) {
    $NewUserPath = (($PathParts + $BinDir) -join ';')
    [Environment]::SetEnvironmentVariable('Path',$NewUserPath,'User')
  }
  if (($env:Path -split ';') -notcontains $BinDir) { $env:Path += ";$BinDir" }

  Write-Host ''
  Write-Host '[FENNARK] Installation complete.' -ForegroundColor Green
  Write-Host 'No browser was opened. No dashboard or browser task was installed.' -ForegroundColor Gray
  Write-Host 'Type fennark any time to open the terminal control center.' -ForegroundColor Green
  Write-Host 'Local Claude/Cursor registration is persistent. ChatGPT uses the official Secure MCP Tunnel.' -ForegroundColor Gray
  & node (Join-Path $InstallDir 'src\cli.js')
} finally { Pop-Location }
