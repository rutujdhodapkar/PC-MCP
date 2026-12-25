import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const serverPath = path.join(root, 'server', 'index.js');
const settingsDir = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'Fennark', 'PCBridge');
const settingsPath = path.join(settingsDir, 'settings.json');

function loadSettings() {
  try { return JSON.parse(fs.readFileSync(settingsPath, 'utf8')); }
  catch { return {}; }
}
function saveSettings(value) {
  fs.mkdirSync(settingsDir, { recursive: true });
  fs.writeFileSync(settingsPath, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });
}
function printConfig() {
  const config = { mcpServers: { 'fennark-pc-bridge': { command: process.execPath, args: [serverPath] } } };
  console.log('Copy this MCP server entry into your MCP-compatible client configuration:');
  console.log(JSON.stringify(config, null, 2));
  console.log('\nThis is standard local MCP over stdio. No specific AI agent, account, cloud service, or tunnel is required.');
}
function status() {
  console.log('Fennark PC Bridge');
  console.log('Version: 0.4.0');
  console.log('Mode: local / single PC');
  console.log('Server: ' + serverPath);
  console.log('Server file: ' + (fs.existsSync(serverPath) ? 'present' : 'MISSING'));
  console.log('Local settings: ' + (fs.existsSync(settingsPath) ? 'present' : 'not created'));
  console.log('Agent registrations: none (agent-agnostic mode)');
}
function usage() {
  console.log('Fennark PC Bridge — local MCP');
  console.log('  fennark start             Start the local MCP server');
  console.log('  fennark connect --manual  Print generic MCP configuration');
  console.log('  fennark status            Show local installation status');
  console.log('  fennark --version         Show version');
}
const [command, option] = process.argv.slice(2);
if (command === 'start') {
  const { spawn } = await import('node:child_process');
  const child = spawn(process.execPath, [serverPath], { stdio: 'inherit', windowsHide: true });
  child.on('exit', code => { process.exitCode = code ?? 0; });
} else if (command === 'connect' && option === '--manual') {
  printConfig();
} else if (command === 'status') {
  status();
} else if (command === '--version' || command === '-v') {
  console.log('Fennark PC Bridge 0.4.0');
} else if (!command) {
  usage();
} else {
  usage();
  process.exitCode = 1;
}
