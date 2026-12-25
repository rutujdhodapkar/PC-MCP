import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const home = os.homedir();
const serverPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'server', 'index.js').replaceAll('\\', '/');
const serverConfig = { command: process.execPath, args: [serverPath] };

export function mergeMcpConfig(file, serverName = 'fennark-pc-bridge') {
  let config = {};
  try { config = JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw new Error(`Cannot parse ${file}: ${error.message}`); }
  config.mcpServers ??= {};
  config.mcpServers[serverName] = serverConfig;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.fennark-tmp`;
  fs.writeFileSync(temp, `${JSON.stringify(config, null, 2)}\\n`, { mode: 0o600 });
  fs.renameSync(temp, file);
  return file;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.platform !== 'win32') throw new Error('Automatic local client registration currently supports Windows only.');
  const appData = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
  const targets = [
    ['Claude Desktop', path.join(appData, 'Claude', 'claude_desktop_config.json')],
    ['Cursor', path.join(home, '.cursor', 'mcp.json')]
  ];
  for (const [client, file] of targets) console.log(`Connected ${client}: ${mergeMcpConfig(file)}`);
  console.log('Updated the existing Fennark entry; unrelated MCP servers were preserved.');
}
