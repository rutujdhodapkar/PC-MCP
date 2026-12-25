$ErrorActionPreference = 'Stop'
$Repo = 'https://github.com/rutujdhodapkar/PC-MCP.git'
$InstallDir = Join-Path $env:LOCALAPPDATA 'Fennark\PCBridge'
$Node = Get-Command node -ErrorAction SilentlyContinue
if (-not $Node) { throw 'Node.js 20+ is required. Install it from https://nodejs.org/ and rerun this command.' }
$Major = [int]((& node --version).TrimStart('v').Split('.')[0])
if ($Major -lt 20) { throw 'Node.js 20 or newer is required.' }
if (Test-Path (Join-Path $InstallDir '.git')) {
  git -C $InstallDir pull --ff-only
} else {
  New-Item -ItemType Directory -Force -Path (Split-Path $InstallDir) | Out-Null
  if (Test-Path $InstallDir) { throw "Install directory exists but is not a Git clone: $InstallDir" }
  git clone $Repo $InstallDir
}
Push-Location $InstallDir
try {
  npm install --omit=dev
  npm run install:clients
  $TaskName = 'FennarkPCBridgeDashboard'
  $Action = New-ScheduledTaskAction -Execute 'node.exe' -Argument (Join-Path $InstallDir 'src\dashboard.js')
  $Trigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
  $Principal = New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType Interactive -RunLevel Limited
  $Settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew
  Register-ScheduledTask -TaskName $TaskName -Action $Action -Trigger $Trigger -Principal $Principal -Settings $Settings -Force | Out-Null
  Start-ScheduledTask -TaskName $TaskName
  Start-Process 'http://127.0.0.1:4317'
  Write-Host 'Fennark PC Bridge installed. Open http://127.0.0.1:4317 to manage connections.' -ForegroundColor Green
} finally { Pop-Location }
