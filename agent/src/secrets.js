import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';

export const credentialFile = path.join(process.env.LOCALAPPDATA||path.join(os.homedir(),'AppData','Local'),'Fennark','PCBridge','credentials.dpapi.json');
export function loadCredentials() {
 const fromEnv={gatewayUrl:process.env.FENNARK_GATEWAY_URL,deviceId:process.env.FENNARK_DEVICE_ID,deviceToken:process.env.FENNARK_DEVICE_TOKEN};
 if(fromEnv.gatewayUrl&&fromEnv.deviceId&&fromEnv.deviceToken)return fromEnv;
 if(process.platform!=='win32'||!fs.existsSync(credentialFile))return fromEnv;
 const script = String.raw`$ErrorActionPreference='Stop'; $j=Get-Content -Raw -LiteralPath $env:FENNARK_SECRET_FILE | ConvertFrom-Json; function Dec([string]$v){$s=ConvertTo-SecureString $v; $p=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($s); try{[Runtime.InteropServices.Marshal]::PtrToStringBSTR($p)}finally{[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($p)}}; @{gatewayUrl=(Dec $j.gatewayUrl);deviceId=(Dec $j.deviceId);deviceToken=(Dec $j.deviceToken)} | ConvertTo-Json -Compress`;
 const result=spawnSync('powershell.exe',['-NoLogo','-NoProfile','-NonInteractive','-Command',script],{encoding:'utf8',windowsHide:true,env:{...process.env,FENNARK_SECRET_FILE:credentialFile}});
 if(result.status!==0)throw new Error('Could not decrypt the current-user DPAPI credential file.');
 const saved=JSON.parse(result.stdout.trim());
 return {gatewayUrl:fromEnv.gatewayUrl||saved.gatewayUrl,deviceId:fromEnv.deviceId||saved.deviceId,deviceToken:fromEnv.deviceToken||saved.deviceToken};
}
