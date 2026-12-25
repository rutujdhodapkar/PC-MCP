import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const home = os.homedir();
const serverPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'server', 'index.js').replaceAll('\\', '/');
const serverConfig = { command: process.execPath, args: [serverPath] };

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return {}; throw new Error(`Cannot parse ${file}: ${error.message}`); }
}
function writeConfig(file) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const config = readJson(file);
  config.mcpServers ??= {};
  config.mcpServers['fennark-pc-bridge'] = serverConfig;
  const temp = `${file}.fennark-tmp`;
  fs.writeFileSync(temp, `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600 });
  fs.renameSync(temp, file);
  return file;
}

if (process.platform !== 'win32') throw new Error('Automatic client registration currently supports Windows only.');
const appData = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
const targets = [
  ['Claude Desktop', path.join(appData, 'Claude', 'claude_desktop_config.json')],
  ['Cursor', path.join(home, '.cursor', 'mcp.json')]
];
for (const [client, file] of targets) console.log(`Connected ${client}: ${writeConfig(file)}`);
console.log('Registration is idempotent: re-running updates the same Fennark entry and preserves other MCP servers.');
