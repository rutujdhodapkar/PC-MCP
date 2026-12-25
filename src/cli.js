import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import readline from 'node:readline';

const VERSION='0.6.0';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const serverPath=path.join(root,'server','index.js');
const localRoot=path.join(process.env.LOCALAPPDATA||path.join(os.homedir(),'AppData','Local'),'Fennark','PCBridge');
const statePath=path.join(localRoot,'session.json'), lockPath=path.join(localRoot,'session.lock'), stopPath=path.join(localRoot,'stop.request');
const codexConfig=path.join(os.homedir(),'.codex','config.toml');
const C={cyan:'\x1b[36m',green:'\x1b[32m',yellow:'\x1b[33m',red:'\x1b[31m',dim:'\x1b[2m',reset:'\x1b[0m',inverse:'\x1b[7m',clear:'\x1b[2J\x1b[H'};
const mcpConfig=()=>({mcpServers:{'fennark-pc-bridge':{command:process.execPath,args:[serverPath]}}});
const q=v=>"'"+String(v).replace(/'/g,"''")+"'";
const toml=v=>JSON.stringify(String(v));
function printConfig(){console.log(JSON.stringify(mcpConfig(),null,2));}
function isPidAlive(pid){try{process.kill(pid,0);return Number.isInteger(pid)&&pid>0;}catch{return false;}}
function status(){
 let active=false;try{const s=JSON.parse(fs.readFileSync(statePath,'utf8'));active=Date.now()-s.heartbeat<10000;}catch{}
 console.log('Fennark PC Bridge '+VERSION+'\nMode: local / one PC / session-gated\nPC: '+os.hostname()+'\nServer: '+serverPath+'\nSession: '+(active?'ACTIVE':'STOPPED')+'\nNetwork listener: none (local stdio)');
}
function elevate(){
 const ps='$node = '+q(process.execPath)+'; $cli = '+q(fileURLToPath(import.meta.url))+'; Start-Process -FilePath $node -ArgumentList @($cli, "--session-host") -Verb RunAs -Wait';
 const r=spawnSync('powershell.exe',['-NoProfile','-EncodedCommand',Buffer.from(ps,'utf16le').toString('base64')],{stdio:'inherit'});
 if(r.error)throw r.error;if(r.status!==0)process.exitCode=r.status??1;
}
function configureChatGPT(){
 const header='[mcp_servers.fennark-pc-bridge]';
 const block=[header,'command = '+toml(process.execPath),'args = ['+toml(serverPath)+']','enabled = true'];
 fs.mkdirSync(path.dirname(codexConfig),{recursive:true});
 let original='';try{original=fs.readFileSync(codexConfig,'utf8');}catch{}
 const lines=original.replace(/\r\n/g,'\n').split('\n');
 const start=lines.findIndex(x=>x.trim()===header);
 if(start>=0){let end=start+1;while(end<lines.length&&!/^\s*\[[^\]]+\]\s*(#.*)?$/.test(lines[end]))end++;lines.splice(start,end-start,...block);}
 else{while(lines.length&&lines.at(-1)==='')lines.pop();if(lines.length)lines.push('','');lines.push(...block,'');}
 const next=lines.join('\n');
 if(next!==original){if(original){const backup=codexConfig+'.fennark-backup-'+Date.now();fs.copyFileSync(codexConfig,backup);console.log('Backup: '+backup);}fs.writeFileSync(codexConfig,next,'utf8');}
 return codexConfig;
}
function launchChatGPT(){
 const ps="(Get-StartApps | Where-Object { $_.Name -match 'ChatGPT' } | Select-Object -First 1).AppID";
 const r=spawnSync('powershell.exe',['-NoProfile','-Command',ps],{encoding:'utf8',windowsHide:true});
 const id=(r.stdout||'').trim().split(/\r?\n/).filter(Boolean).pop();
 if(!id)return false;
 const p=spawn('explorer.exe',['shell:AppsFolder\\'+id],{detached:true,stdio:'ignore',windowsHide:true});p.unref();return true;
}
function copyConfig(){const r=spawnSync('clip.exe',[],{input:JSON.stringify(mcpConfig(),null,2),encoding:'utf8',windowsHide:true});return !r.error&&r.status===0;}
function waitKey(msg='Press ENTER to return...'){return new Promise(resolve=>{const rl=readline.createInterface({input:process.stdin,output:process.stdout});rl.question('\n'+msg,()=>{rl.close();resolve();});});}
async function menu(title,subtitle,items){
 if(!process.stdin.isTTY||!process.stdout.isTTY){
  console.log(title+'\n'+subtitle);items.forEach((x,i)=>console.log((i+1)+'. '+x));
  const rl=readline.createInterface({input:process.stdin,output:process.stdout});
  const a=await new Promise(r=>rl.question('Choose: ',v=>{rl.close();r(v)}));const n=Number(a);return n>=1&&n<=items.length?n-1:-1;
 }
 readline.emitKeypressEvents(process.stdin);const wasRaw=process.stdin.isRaw;process.stdin.setRawMode(true);process.stdin.resume();
 return new Promise(resolve=>{
  let i=0;
  const draw=()=>{process.stdout.write(C.clear+C.cyan+' FENNARK PC BRIDGE'+C.reset+'\n '+subtitle+'\n\n');items.forEach((x,n)=>console.log(n===i?C.inverse+'  ❯ '+x+'  '+C.reset:'    '+x));console.log('\n'+C.dim+' ↑/↓ Navigate   ENTER Select   Q Quit '+C.reset);};
  const done=v=>{process.stdin.off('keypress',key);if(!wasRaw)process.stdin.setRawMode(false);resolve(v);};
  const key=(_,k={})=>{if(k.name==='up')i=(i+items.length-1)%items.length;else if(k.name==='down')i=(i+1)%items.length;else if(k.name==='return')return done(i);else if(k.name==='q'||(k.ctrl&&k.name==='c'))return done(-1);else return;draw();};
  process.stdin.on('keypress',key);draw();
 });
}
async function sessionHost(){
 fs.mkdirSync(localRoot,{recursive:true});
 if(fs.existsSync(lockPath)){
  let pid=0,fresh=false;try{pid=Number(fs.readFileSync(lockPath,'utf8'));const s=JSON.parse(fs.readFileSync(statePath,'utf8'));fresh=Date.now()-s.heartbeat<10000;}catch{}
  if(fresh&&isPidAlive(pid)){console.error('A Fennark session is already active (PID '+pid+').');process.exitCode=1;return;}
  try{fs.unlinkSync(lockPath);}catch{}try{fs.unlinkSync(statePath);}catch{}
 }
 try{fs.writeFileSync(lockPath,String(process.pid),{flag:'wx'});}catch{console.error('Could not acquire the single-PC session lock.');process.exitCode=1;return;}
 let closed=false;const started=new Date().toISOString();
 const write=()=>{const tmp=statePath+'.tmp';fs.writeFileSync(tmp,JSON.stringify({pid:process.pid,started_at:started,heartbeat:Date.now(),machine:os.hostname()}));fs.renameSync(tmp,statePath);};
 const cleanup=()=>{if(closed)return;closed=true;clearInterval(timer);for(const f of [statePath,stopPath,lockPath])try{fs.unlinkSync(f);}catch{}if(process.stdin.isTTY&&process.stdin.isRaw)process.stdin.setRawMode(false);console.log('\n'+C.yellow+'[FENNARK] Session ended. Access revoked.'+C.reset);};
 write();const timer=setInterval(()=>{try{if(fs.existsSync(stopPath)){cleanup();return;}write();}catch(e){console.error(e.message);cleanup();}},2000);timer.unref();
 process.on('SIGINT',()=>{cleanup();process.exit(0);});process.on('SIGTERM',cleanup);
 console.log('[FENNARK] UAC approved. Agent commands remain at the MCP client user privilege level.');
 while(!closed){
  const choice=await menu('FENNARK PC BRIDGE','PC: '+os.hostname()+'  |  SESSION ACTIVE  |  LOCAL ONLY',[
   'Connect ChatGPT Desktop automatically',
   'Connect another MCP client (show config)',
   'Copy MCP config to clipboard',
   'Open ChatGPT MCP config folder',
   'Refresh session status',
   'STOP session and revoke access'
  ]);
  if(choice===0){
   try{const p=configureChatGPT();console.log(C.green+'\n[CONFIGURED] '+p+C.reset);if(launchChatGPT()){console.log('[OPENED] ChatGPT Desktop launch requested.');console.log('If it was already open, use Settings → MCP servers → Restart. Then type /mcp in a chat to verify.');}else console.log('ChatGPT Desktop was not found. Install it, then open Settings → MCP servers and restart.');}catch(e){console.error(C.red+'Setup failed: '+e.message+C.reset);}
   await waitKey();
  }else if(choice===1){console.log('\nAdd this STDIO config to your MCP client:');printConfig();await waitKey();}
  else if(choice===2){const copied=copyConfig();console.log(copied?C.green+'\n[ COPIED ] MCP config copied to clipboard.'+C.reset:'Clipboard unavailable; config follows:');if(!copied)printConfig();await waitKey();}
  else if(choice===3){const p=spawn('explorer.exe',[path.dirname(codexConfig)],{detached:true,stdio:'ignore'});p.unref();console.log('\nOpened '+path.dirname(codexConfig));await waitKey();}
  else if(choice===4){console.log('\nSession active on '+os.hostname()+'.');await waitKey();}
  else cleanup();
 }
}
const [command,option]=process.argv.slice(2);
if(command==='--session-host')await sessionHost();
else if(command==='start')elevate();
else if(command==='stop'){try{if(!fs.existsSync(statePath))console.log('No active session.');else{fs.writeFileSync(stopPath,new Date().toISOString());console.log('Stop requested.');}}catch(e){console.error(e.message);process.exitCode=1;}}
else if(command==='connect'&&option==='--manual'){console.log('Local MCP stdio config (active session required):');printConfig();}
else if(command==='status')status();
else if(command==='--version'||command==='-v')console.log('Fennark PC Bridge '+VERSION);
else console.log('Fennark PC Bridge '+VERSION+'\n  fennark start\n  fennark stop\n  fennark status\n  fennark connect --manual');
