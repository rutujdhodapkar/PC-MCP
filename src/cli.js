import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { fileURLToPath } from 'node:url';
import { mergeMcpConfig } from './connect-clients.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const appRoot = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'Fennark', 'PCBridge');
const settingsPath = path.join(appRoot, 'settings.json');
const tunnelBin = path.join(root, 'tools', 'tunnel-client.exe');
const serverPath = path.join(root, 'server', 'index.js');
const rl = createInterface({ input: stdin, output: stdout });
const settings = (() => { try { return JSON.parse(fs.readFileSync(settingsPath, 'utf8')); } catch { return {}; } })();
function saveSettings() { fs.mkdirSync(path.dirname(settingsPath), { recursive: true }); fs.writeFileSync(settingsPath, JSON.stringify(settings, null, 2) + '\n', { mode: 0o600 }); }
function line(s='') { stdout.write(s + '\n'); }
function header() {
  console.clear();
  line('\x1b[36m╔══════════════════════════════════════════════════════════════╗\x1b[0m');
  line('\x1b[36m║                 F E N N A R K   P C   B R I D G E            ║\x1b[0m');
  line('\x1b[36m║                         v0.3.0                               ║\x1b[0m');
  line('\x1b[36m╚══════════════════════════════════════════════════════════════╝\x1b[0m');
  line('  One local MCP server. Multiple AI clients. Persistent setup.\n');
}
function run(command,args,options={}) { return spawnSync(command,args,{stdio:'inherit',windowsHide:false,...options}); }
function readSecret(prompt) {
  return new Promise(resolve => {
    stdout.write(prompt);
    if (!stdin.isTTY || !stdin.setRawMode) { rl.question('').then(resolve); return; }
    let value=''; const wasRaw=stdin.isRaw; rl.pause(); stdin.setRawMode(true); stdin.resume();
    const done=()=>{ stdin.setRawMode(Boolean(wasRaw)); stdin.pause(); stdin.removeListener('data',onData); rl.resume(); stdout.write('\n'); resolve(value); };
    const onData=chunk=>{ for (const c of chunk.toString('utf8')) {
      if (c==='\u0003') { done(); process.exit(130); }
      if (c==='\r'||c==='\n') { done(); return; }
      if (c==='\u007f'||c==='\b') value=value.slice(0,-1);
      else if (c>=' ') value+=c;
    }};
    stdin.on('data',onData);
  });
}
async function connectLocal() {
  if (process.platform !== 'win32') return line('Automatic local client registration currently supports Windows only.');
  const appData=process.env.APPDATA||path.join(os.homedir(),'AppData','Roaming');
  const targets=[['Claude Desktop',path.join(appData,'Claude','claude_desktop_config.json')],['Cursor',path.join(os.homedir(),'.cursor','mcp.json')]];
  for (const [name,file] of targets) { try { line('  ✓ '+name+': '+mergeMcpConfig(file)); } catch(e) { line('  ! '+name+': '+e.message); } }
  line('\nRestart an AI desktop app once if it was already open. This registration persists across PC Bridge restarts.');
}
async function connectCustom() {
  line('\nCUSTOM MCP CLIENT');
  line('Enter the full path to that client’s MCP JSON config file.');
  const file=(await rl.question('Config path: ')).trim().replace(/^"|"$/g,'');
  if (!file) return;
  try { line('\n✓ Added/updated Fennark in '+mergeMcpConfig(path.resolve(file))); line('Existing entries were preserved. Restart that client once to load the updated config.'); }
  catch(e) { line('\n✗ '+e.message); }
}
async function connectChatGPT() {
  line('\nCHATGPT — SECURE MCP TUNNEL');
  line('Uses OpenAI’s official outbound-only tunnel client. Your PC is not exposed to the public internet.');
  if (!fs.existsSync(tunnelBin)) { line('\n✗ tunnel-client.exe missing. Rerun the installer to install it.'); return; }
  const tunnelId=(await rl.question('Tunnel ID'+(settings.chatgptTunnelId?' ['+settings.chatgptTunnelId+']':'')+': ')).trim()||settings.chatgptTunnelId;
  if (!/^tunnel_(?:[a-z0-9]{4}_)?[a-z0-9]{32}$/.test(tunnelId||'')) { line('Invalid tunnel ID. Create one in OpenAI Platform → Organization → Tunnels.'); return; }
  const key=await readSecret('Runtime API key (hidden; grant Tunnels Read + Use): ');
  if (!key || !key.trim()) { line('No key supplied. Nothing changed.'); return; }
  settings.chatgptTunnelId=tunnelId; saveSettings();
  const env={...process.env,CONTROL_PLANE_API_KEY:key,CONTROL_PLANE_TUNNEL_ID:tunnelId};
  const profile='fennark-pc-bridge';
  if (settings.chatgptProfileTunnelId!==tunnelId) {
    line('\nCreating the local tunnel profile…');
    const command='"'+process.execPath+'" "'+serverPath+'"';
    const init=run(tunnelBin,['init','--sample','sample_mcp_stdio_local','--profile',profile,'--tunnel-id',tunnelId,'--mcp-command',command],{env});
    if (init.status!==0) { line('Profile setup failed. Review the error above. Fennark did not save your API key.'); return; }
    settings.chatgptProfileTunnelId=tunnelId; saveSettings();
  }
  line('\nChecking tunnel permissions and local MCP server…');
  const doctor=run(tunnelBin,['doctor','--profile',profile,'--explain'],{env});
  if (doctor.status!==0) { line('Tunnel check failed. Verify the runtime key has Tunnels Read + Use and the tunnel is associated with the intended workspace.'); return; }
  line('\nCreate the ChatGPT connector once: Plugins → + → Add custom MCP server → Connection: Tunnel.');
  line('Enter this tunnel ID: '+tunnelId);
  line('After creating it, you do not need to add it again. Keep this terminal running while ChatGPT needs access.');
  line('\nStarting tunnel-client. Press Ctrl+C to stop it.\n');
  run(tunnelBin,['run','--profile',profile],{env});
}
function status() {
  line('\nSTATUS');
  line('  Install: '+root);
  line('  Node: '+process.version);
  line('  OpenAI tunnel client: '+(fs.existsSync(tunnelBin)?'installed':'not installed'));
  line('  ChatGPT tunnel ID: '+(settings.chatgptTunnelId||'not configured'));
  const appData=process.env.APPDATA||path.join(os.homedir(),'AppData','Roaming');
  for (const [n,p] of [['Claude Desktop',path.join(appData,'Claude','claude_desktop_config.json')],['Cursor',path.join(os.homedir(),'.cursor','mcp.json')]]) {
    let yes=false; try { yes=Boolean(JSON.parse(fs.readFileSync(p,'utf8')).mcpServers?.['fennark-pc-bridge']); } catch {}
    line('  '+n+': '+(yes?'connected':'not registered'));
  }
}
async function main() {
  if (process.argv.includes('--version')||process.argv.includes('-v')) { line('Fennark PC Bridge 0.3.0'); return; }
  if (process.argv[2]==='connect'&&process.argv[3]==='chatgpt') return connectChatGPT();
  if (process.argv[2]==='connect'&&process.argv[3]==='local') return connectLocal();
  if (process.argv[2]==='connect'&&process.argv[3]==='custom') return connectCustom();
  while (true) {
    header();
    line('  [1] Connect / repair Claude Desktop + Cursor');
    line('  [2] Connect ChatGPT (OpenAI Secure MCP Tunnel)');
    line('  [3] Connect any custom MCP client');
    line('  [4] Status');
    line('  [5] Exit\n');
    const choice=(await rl.question('  Select an option: ')).trim();
    if (choice==='1') await connectLocal();
    else if (choice==='2') await connectChatGPT();
    else if (choice==='3') await connectCustom();
    else if (choice==='4') status();
    else if (choice==='5'||choice.toLowerCase()==='q') break;
    else line('  Invalid option.');
    if (choice!=='2') await rl.question('\n  Press Enter to continue…');
  }
}
main().catch(e=>{ console.error(e); process.exitCode=1; }).finally(()=>rl.close());
