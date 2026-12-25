import os from 'node:os';
import { spawn } from 'node:child_process';
import { loadCredentials } from './secrets.js';
import { validateConfig, appendBounded, normalizeTimeout, isCommandEnvelope, VERSION, MAX_OUTPUT, HEARTBEAT_MS, POLL_MS } from './agent-core.js';

const credentials=loadCredentials();
const {base}=validateConfig(credentials);
const deviceId=credentials.deviceId;
const token=credentials.deviceToken;

const headers = {
  authorization: `Bearer ${token}`,
  'x-fennark-device-id': deviceId,
  'content-type': 'application/json'
};
let stopping = false;
let lastHeartbeat = 0;

async function post(path, body = {}) {
  const response = await fetch(base + path, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) throw new Error(`Gateway returned HTTP ${response.status}`);
  return response.json();
}

function executePowerShell(command, timeoutSeconds) {
  return new Promise(resolve => {
    const child = spawn('powershell.exe', [
      '-NoLogo', '-NoProfile', '-NonInteractive',
      '-ExecutionPolicy', 'RemoteSigned', '-Command', command
    ], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '', stderr = '', settled = false;
    const append = (current, chunk) => appendBounded(current,chunk.toString('utf8'),MAX_OUTPUT);
    const finish = value => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };
    const timer = setTimeout(() => {
      child.kill();
      finish({ exitCode: 124, stdout, stderr: stderr + '\nCommand timed out.', timedOut: true });
    }, normalizeTimeout(timeoutSeconds) * 1000);
    child.stdout.on('data', chunk => { stdout = append(stdout, chunk); });
    child.stderr.on('data', chunk => { stderr = append(stderr, chunk); });
    child.on('error', error => finish({ exitCode: 1, stdout, stderr: String(error), timedOut: false }));
    child.on('close', code => finish({ exitCode: code ?? 1, stdout, stderr, timedOut: false }));
  });
}

async function heartbeat() {
  await post('/v1/agent/heartbeat', {
    hostname: os.hostname(), platform: process.platform, agentVersion: VERSION
  });
  lastHeartbeat = Date.now();
}

async function poll() {
  const { command } = await post('/v1/agent/next-command');
  if (!command) return;
  if (!isCommandEnvelope(command)) {
    console.error('Ignoring malformed command envelope.');
    return;
  }
  // The cloud API only returns commands whose status has already been explicitly approved.
  const result = await executePowerShell(command.command, command.timeoutSeconds);
  await post(`/v1/agent/commands/${encodeURIComponent(command.id)}/result`, result);
  console.log(`Completed approved command ${command.id} (exit ${result.exitCode}).`);
}

async function main() {
  console.log(`Fennark PC agent ${VERSION} started on ${os.hostname()}.`);
  console.log('Outbound HTTPS only. PowerShell runs as the current Windows user.');
  while (!stopping) {
    try {
      if (Date.now() - lastHeartbeat >= HEARTBEAT_MS) await heartbeat();
      await poll();
    } catch (error) {
      console.error('Cloud connection:', error.message);
      await new Promise(resolve => setTimeout(resolve, POLL_MS));
    }
    if (!stopping) await new Promise(resolve => setTimeout(resolve, POLL_MS));
  }
}
process.on('SIGINT', () => { stopping = true; });
process.on('SIGTERM', () => { stopping = true; });
await main();
