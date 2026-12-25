import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import readline from 'node:readline';

const VERSION = '0.5.0';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const serverPath = path.join(root, 'server', 'index.js');
const localRoot = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'Fennark', 'PCBridge');
const statePath = path.join(localRoot, 'session.json');
const lockPath = path.join(localRoot, 'session.lock');
const stopPath = path.join(localRoot, 'stop.request');

function config() {
  return { mcpServers: { 'fennark-pc-bridge': { command: process.execPath, args: [serverPath] } } };
}
function printConfig() {
  console.log(JSON.stringify(config(), null, 2));
}
function status() {
  let active = false;
  try {
    const s = JSON.parse(fs.readFileSync(statePath, 'utf8'));
    active = Date.now() - s.heartbeat < 10000;
  } catch {}
  console.log('Fennark PC Bridge');
  console.log('Version: ' + VERSION);
  console.log('Mode: local / single PC / session-gated');
  console.log('Server: ' + serverPath);
  console.log('Server file: ' + (fs.existsSync(serverPath) ? 'present' : 'MISSING'));
  console.log('PC access session: ' + (active ? 'ACTIVE' : 'STOPPED'));
  console.log('Network listener: none (local stdio only)');
}
function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid < 1) return false;
  try { process.kill(pid, 0); return true; } catch { return false; }
}
function quotePs(value) { return "'" + String(value).replace(/'/g, "''") + "'"; }
function elevate() {
  const ps = [
    '$node = ' + quotePs(process.execPath),
    '$cli = ' + quotePs(fileURLToPath(import.meta.url)),
    "Start-Process -FilePath $node -ArgumentList @($cli, '--session-host') -Verb RunAs -Wait"
  ].join('; ');
  const encoded = Buffer.from(ps, 'utf16le').toString('base64');
  const result = spawnSync('powershell.exe', ['-NoProfile', '-EncodedCommand', encoded], { stdio: 'inherit', windowsHide: false });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exitCode = result.status ?? 1;
}
function showAgentOptions() {
  console.log('\nConnect an MCP client (one PC; local stdio only):');
  console.log('  1. ChatGPT Desktop — create/import a local MCP app/plugin, then use this server entry');
  console.log('  2. Other MCP client — use the standard mcpServers entry below');
  console.log('  3. Copy/show server entry');
  console.log('  4. Back to session dashboard');
  console.log('\n' + JSON.stringify(config(), null, 2));
  console.log('\nChatGPT web/mobile cannot connect directly to a localhost stdio process. Use ChatGPT Desktop local-app support.');
}
async function sessionHost() {
  fs.mkdirSync(localRoot, { recursive: true });
  if (fs.existsSync(lockPath)) {
    let oldPid = 0;
    let oldSessionFresh = false;
    try {
      oldPid = Number(fs.readFileSync(lockPath, 'utf8').trim());
      const oldState = JSON.parse(fs.readFileSync(statePath, 'utf8'));
      oldSessionFresh = Number.isFinite(oldState.heartbeat) && Date.now() - oldState.heartbeat < 10000;
    } catch {}
    if (oldSessionFresh && isPidAlive(oldPid)) {
      console.error('A Fennark session is already running on this PC (PID ' + oldPid + ').');
      process.exitCode = 1;
      return;
    }
    try { fs.unlinkSync(lockPath); } catch {}
    try { fs.unlinkSync(statePath); } catch {}
  }
  try { fs.writeFileSync(lockPath, String(process.pid), { flag: 'wx' }); }
  catch { console.error('Could not acquire the single-PC session lock.'); process.exitCode = 1; return; }

  let closed = false;
  const writeState = () => {
    const data = JSON.stringify({ pid: process.pid, started_at: startedAt, heartbeat: Date.now(), machine: os.hostname(), mode: 'local-stdio' });
    const tmp = statePath + '.tmp';
    fs.writeFileSync(tmp, data);
    fs.renameSync(tmp, statePath);
  };
  const startedAt = new Date().toISOString();
  const cleanup = () => {
    if (closed) return;
    closed = true;
    clearInterval(heartbeatTimer);
    try { fs.unlinkSync(statePath); } catch {}
    try { fs.unlinkSync(stopPath); } catch {}
    try { fs.unlinkSync(lockPath); } catch {}
    console.log('\n[FENNARK] Session ended. All subsequent MCP tool calls are denied.');
  };
  writeState();
  const heartbeatTimer = setInterval(() => {
    try {
      if (fs.existsSync(stopPath)) { cleanup(); rl.close(); return; }
      writeState();
    } catch (e) { console.error('[FENNARK] Session heartbeat failed:', e.message); cleanup(); rl.close(); }
  }, 2000);
  heartbeatTimer.unref();

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const dashboard = () => {
    if (closed) return;
    console.log('\n======================================');
    console.log(' FENNARK PC BRIDGE — ACTIVE SESSION');
    console.log('======================================');
    console.log('PC: ' + os.hostname());
    console.log('Session PID: ' + process.pid);
    console.log('Access: enabled only while this window/session is running');
    console.log('Network: no listener; MCP over local stdio');
    console.log('\n  [1] Connect ChatGPT Desktop');
    console.log('  [2] Connect another MCP client');
    console.log('  [3] Show MCP configuration');
    console.log('  [4] Refresh / show connected-session status');
    console.log('  [5] STOP session and revoke access');
    rl.question('\nChoose an action: ', answer => {
      if (answer.trim() === '1') {
        console.log('\nChatGPT Desktop: create/import a local MCP app/plugin and add this local stdio server:');
        printConfig();
        console.log('ChatGPT web/mobile cannot connect directly to localhost. Local app support is desktop-only.');
      } else if (answer.trim() === '2' || answer.trim() === '3') {
        console.log('\nAdd this standard MCP server entry to the MCP client:');
        printConfig();
      } else if (answer.trim() === '4') {
        console.log('\nSession active. Only one Fennark session can run on this PC.');
      } else if (answer.trim() === '5' || answer.trim().toLowerCase() === 'q') {
        cleanup();
        rl.close();
        return;
      } else {
        console.log('Choose 1–5.');
      }
      dashboard();
    });
  };
  rl.on('close', cleanup);
  process.on('SIGINT', () => { cleanup(); process.exit(0); });
  process.on('SIGTERM', cleanup);
  console.log('[FENNARK] Windows administrator authorization granted for the session manager.');
  console.log('[FENNARK] MCP commands still execute as the Windows account running the MCP client; UAC does not silently elevate agent commands.');
  dashboard();
}
function usage() {
  console.log('Fennark PC Bridge ' + VERSION + ' — local, single-PC session');
  console.log('  fennark start             Request Windows UAC, then open the session manager');
  console.log('  fennark stop              Stop the active session and revoke MCP access');
  console.log('  fennark connect --manual  Print the local stdio MCP configuration');
  console.log('  fennark status            Show local session status');
}
const [command, option] = process.argv.slice(2);
if (command === '--session-host') {
  await sessionHost();
} else if (command === 'start') {
  elevate();
} else if (command === 'stop') {
  try {
    fs.mkdirSync(localRoot, { recursive: true });
    if (!fs.existsSync(statePath)) { console.log('No active Fennark session.'); }
    else { fs.writeFileSync(stopPath, new Date().toISOString()); console.log('Stop requested. The session manager will revoke access.'); }
  } catch (e) { console.error('Could not stop session:', e.message); process.exitCode = 1; }
} else if (command === 'connect' && option === '--manual') {
  console.log('Local MCP stdio configuration (works only while fennark start is active):');
  printConfig();
} else if (command === 'status') {
  status();
} else if (command === '--version' || command === '-v') {
  console.log('Fennark PC Bridge ' + VERSION);
} else if (!command) {
  usage();
} else {
  usage();
  process.exitCode = 1;
}
