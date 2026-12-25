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
  Write-Host '[FENNARK] Checking dependency advisories...' -ForegroundColor Cyan
  npm audit --omit=dev
  if ($LASTEXITCODE -ne 0) { Write-Warning 'Dependency advisories remain. Installation will continue; no breaking automatic upgrades were applied.' }

  # Remove obsolete v0.2 browser dashboard task if it exists.
  Stop-ScheduledTask -TaskName 'FennarkPCBridgeDashboard' -ErrorAction SilentlyContinue
  Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" -ErrorAction SilentlyContinue | Where-Object { $_.CommandLine -like '*dashboard.js*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  Unregister-ScheduledTask -TaskName 'FennarkPCBridgeDashboard' -Confirm:$false -ErrorAction SilentlyContinue

  New-Item -ItemType Directory -Force -Path $BinDir | Out-Null
  $Shim = Join-Path $BinDir 'fennark.cmd'
  $ShimContent = "@echo off`r`nnode `"%LOCALAPPDATA%\Fennark\PCBridge\src\cli.js`" %*`r`n"
  [System.IO.File]::WriteAllText($Shim, $ShimContent, [System.Text.Encoding]::ASCII)
  $UserPath = [Environment]::GetEnvironmentVariable('Path','User')
  $PathParts = @($UserPath -split ';' | Where-Object { $_ })
  if ($PathParts -notcontains $BinDir) {
    [Environment]::SetEnvironmentVariable('Path', (($PathParts + $BinDir) -join ';'), 'User')
  }
  if (($env:Path -split ';') -notcontains $BinDir) { $env:Path += ";$BinDir" }

  Write-Host ''
  Write-Host '[FENNARK] Installation complete.' -ForegroundColor Green
  Write-Host 'No agent-specific configuration was modified.' -ForegroundColor Gray
  Write-Host 'Run fennark connect --manual to print the standard local MCP configuration.' -ForegroundColor Green
  Write-Host 'Run fennark start to launch the local MCP server.' -ForegroundColor Green
  & node (Join-Path $InstallDir 'src\cli.js') status
} finally { Pop-Location }
