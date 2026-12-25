import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { ListToolsRequestSchema, CallToolRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const VERSION = '0.5.0';
const MAX_OUTPUT = 30000;
const localRoot = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'Fennark', 'PCBridge');
const sessionPath = path.join(localRoot, 'session.json');
const server = new Server({ name: 'fennark-pc-bridge', version: VERSION }, { capabilities: { tools: {} } });
const allowed = new Set(['whoami','hostname','systeminfo','ipconfig','Get-ComputerInfo','Get-Process','Get-Service','Get-Volume','Get-PhysicalDisk','Get-CimInstance Win32_OperatingSystem','Get-CimInstance Win32_ComputerSystem']);

function assertSessionActive() {
  let state;
  try { state = JSON.parse(fs.readFileSync(sessionPath, 'utf8')); }
  catch { throw new Error('Fennark PC access is OFF. Run "fennark start" and reconnect this MCP client.'); }
  if (!Number.isInteger(state.pid) || Date.now() - Number(state.heartbeat) > 10000) {
    throw new Error('Fennark PC session expired. Run "fennark start" and reconnect this MCP client.');
  }
  try { process.kill(state.pid, 0); }
  catch { throw new Error('Fennark PC session is no longer running. Run "fennark start" and reconnect this MCP client.'); }
}

function runPowerShell(command, { timeoutMs = 15000, cwd = os.homedir() } = {}) {
  return new Promise((resolve) => {
    const child = spawn('powershell.exe', ['-NoLogo','-NoProfile','-NonInteractive','-ExecutionPolicy','RemoteSigned','-Command', command], {
      cwd, windowsHide: true, stdio: ['ignore','pipe','pipe']
    });
    let out = '', err = '', settled = false;
    const append = (current, chunk) => (current + chunk.toString('utf8')).slice(-MAX_OUTPUT);
    const finish = value => { if (settled) return; settled = true; clearTimeout(timer); resolve(value); };
    const timer = setTimeout(() => {
      child.kill();
      finish({ stdout: out, stderr: err + '\nCommand timed out.', code: 124 });
    }, timeoutMs);
    child.stdout.on('data', d => { out = append(out, d); });
    child.stderr.on('data', d => { err = append(err, d); });
    child.on('close', code => finish({ stdout: out, stderr: err, code: code ?? 1 }));
    child.on('error', e => finish({ stdout: out, stderr: String(e), code: 1 }));
  });
}

server.setRequestHandler(ListToolsRequestSchema, async () => {
  assertSessionActive();
  return { tools: [
    { name: 'pc_status', description: 'Return basic local machine and operating-system information. Available only during an active Fennark session.', inputSchema: { type: 'object', properties: {}, additionalProperties: false } },
    { name: 'pc_list_processes', description: 'List running processes, sorted by CPU time. Available only during an active Fennark session.', inputSchema: { type: 'object', properties: { limit: { type: 'integer', minimum: 1, maximum: 50, default: 20 } }, additionalProperties: false } },
    { name: 'pc_run_safe_diagnostic', description: 'Run one exact allowlisted, read-only Windows diagnostic command.', inputSchema: { type: 'object', properties: { command: { type: 'string', enum: [...allowed] } }, required: ['command'], additionalProperties: false } },
    { name: 'pc_terminal_run', description: 'Execute PowerShell on this PC as the Windows account running the MCP client. Commands can modify/delete files, install software, change settings, and access that account. No automatic elevation. Available only while the Fennark session is active.', inputSchema: {
      type: 'object',
      properties: {
        command: { type: 'string', minLength: 1, description: 'PowerShell command or script text to execute.' },
        working_directory: { type: 'string', description: 'Optional existing working directory. Defaults to the current user home directory.' },
        timeout_seconds: { type: 'integer', minimum: 1, maximum: 120, default: 30 }
      },
      required: ['command'],
      additionalProperties: false
    } }
  ] };
});

server.setRequestHandler(CallToolRequestSchema, async (req) => {
  assertSessionActive();
  const { name, arguments: args = {} } = req.params;
  let result;
  if (name === 'pc_status') {
    result = JSON.stringify({ hostname: os.hostname(), platform: os.platform(), release: os.release(), arch: os.arch(), username: os.userInfo().username, cpu: os.cpus()[0]?.model, memoryTotal: os.totalmem(), memoryFree: os.freemem() }, null, 2);
  } else if (name === 'pc_list_processes') {
    const n = Math.min(50, Math.max(1, Number(args.limit) || 20));
    const r = await runPowerShell(`Get-Process | Sort-Object CPU -Descending | Select-Object -First ${n} ProcessName,Id,CPU,WorkingSet64 | Format-Table -AutoSize | Out-String -Width 220`);
    result = `exit=${r.code}\n${r.stdout}\n${r.stderr}`;
  } else if (name === 'pc_run_safe_diagnostic' && allowed.has(args.command)) {
    const r = await runPowerShell(args.command);
    result = `exit=${r.code}\n${r.stdout}\n${r.stderr}`;
  } else if (name === 'pc_terminal_run') {
    if (typeof args.command !== 'string' || !args.command.trim()) throw new Error('command must be a non-empty string.');
    const cwd = args.working_directory ? path.resolve(args.working_directory) : os.homedir();
    if (!fs.existsSync(cwd) || !fs.statSync(cwd).isDirectory()) throw new Error('working_directory must be an existing directory.');
    const seconds = Math.min(120, Math.max(1, Number(args.timeout_seconds) || 30));
    const r = await runPowerShell(args.command, { timeoutMs: seconds * 1000, cwd });
    result = JSON.stringify({ exit_code: r.code, working_directory: cwd, stdout: r.stdout, stderr: r.stderr, timed_out: r.code === 124 }, null, 2);
  } else {
    throw new Error('Unknown tool or invalid arguments.');
  }
  return { content: [{ type: 'text', text: String(result) }] };
});

assertSessionActive();
const transport = new StdioServerTransport();
await server.connect(transport);
