param([switch]$Remove)
$ErrorActionPreference='Stop'
$taskName='FennarkPCBridge'
$root=Split-Path -Parent $MyInvocation.MyCommand.Path
$secretDir=Join-Path $env:LOCALAPPDATA 'Fennark\PCBridge'
$secretFile=Join-Path $secretDir 'credentials.dpapi.json'
if($Remove){
 Unregister-ScheduledTask -TaskName $taskName -Confirm:$false -ErrorAction SilentlyContinue
 Remove-Item $secretFile -Force -ErrorAction SilentlyContinue
 Write-Host 'Fennark PC Bridge auto-start removed; local credentials deleted.' -ForegroundColor Green
 exit 0
}
$gateway=Read-Host 'Gateway HTTPS URL'
if($gateway -notmatch '^https://'){throw 'Gateway must use HTTPS.'}
$deviceId=Read-Host 'Device ID'
$secureToken=Read-Host 'Device token' -AsSecureString
if([string]::IsNullOrWhiteSpace($deviceId)){throw 'Device ID is required.'}
$tokenPtr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureToken)
try{$token=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($tokenPtr)}finally{[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($tokenPtr)}
New-Item -ItemType Directory -Path $secretDir -Force | Out-Null
$doc=[ordered]@{
 gatewayUrl=(ConvertTo-SecureString $gateway -AsPlainText -Force | ConvertFrom-SecureString)
 deviceId=(ConvertTo-SecureString $deviceId -AsPlainText -Force | ConvertFrom-SecureString)
 deviceToken=(ConvertTo-SecureString $token -AsPlainText -Force | ConvertFrom-SecureString)
}
$token=$null
$doc | ConvertTo-Json | Set-Content -LiteralPath $secretFile -Encoding UTF8
$node=(Get-Command node.exe -ErrorAction Stop).Source
$agent=Join-Path $root 'src\agent.js'
$action=New-ScheduledTaskAction -Execute $node -Argument ('"{0}"' -f $agent) -WorkingDirectory $root
$trigger=New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"
$principal=New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited
$settings=New-ScheduledTaskSettingsSet -StartWhenAvailable -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 10 -RestartInterval (New-TimeSpan -Minutes 1)
Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Description 'Fennark PC Bridge outbound HTTPS agent; runs as the signed-in user.' -Force | Out-Null
Start-ScheduledTask -TaskName $taskName
Write-Host 'Installed. Credentials are encrypted with Windows DPAPI for this Windows user.' -ForegroundColor Green
Write-Host 'The agent starts at user logon and runs without elevation. Use .\install.ps1 -Remove to uninstall.'
