#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';

const REPO = 'https://github.com/rutujdhodapkar/PC-MCP.git';
const LOCAL = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
const ROOT = path.join(LOCAL, 'Fennark', 'PCBridge');
const BIN = path.join(LOCAL, 'Fennark', 'bin');
const isWin = process.platform === 'win32';

function npmCliPath() {
  const candidates = [
    path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js'),
    path.join(path.dirname(path.dirname(process.execPath)), 'node_modules', 'npm', 'bin', 'npm-cli.js')
  ];
  const found = candidates.find(candidate => fs.existsSync(candidate));
  if (!found) throw new Error('Could not locate npm-cli.js beside Node.js. Reinstall Node.js with npm included, then rerun.');
  return found;
}
function run(command, args, options = {}) {
  console.log('\n[FENNARK] ' + command + ' ' + args.join(' '));
  let result;
  if (command === 'npm') {
    // Invoke npm's JavaScript entry point with the current Node executable.
    // This avoids Windows npm.cmd / shell resolution entirely.
    result = spawnSync(process.execPath, [npmCliPath(), ...args], { stdio: 'inherit', ...options });
  } else {
    result = spawnSync(command, args, { stdio: 'inherit', ...options });
  }
  if (result.error) throw new Error('Could not launch ' + command + ': ' + result.error.message);
  if (result.status !== 0) throw new Error(command + ' exited with code ' + result.status);
}
function commandExists(command) {
  return spawnSync(isWin ? 'where.exe' : 'which', [command], { stdio: 'ignore' }).status === 0;
}
async function download(url, destination) {
  const response = await fetch(url, { headers: { 'user-agent': 'Fennark-PC-Bridge-Installer', 'accept': 'application/vnd.github+json' } });
  if (!response.ok) throw new Error('Download failed (' + response.status + '): ' + url);
  fs.writeFileSync(destination, Buffer.from(await response.arrayBuffer()));
}
function addUserPath(dir) {
  if (!isWin) return;
  const query = spawnSync('reg.exe', ['query', 'HKCU\\Environment', '/v', 'Path'], { encoding: 'utf8' });
  let existing = '';
  if (query.status === 0) {
    const line = query.stdout.split(/\r?\n/).find(x => /^\s*Path\s+REG_/i.test(x));
    if (line) existing = line.replace(/^\s*Path\s+REG_\w+\s+/, '').trim();
  }
  const parts = existing.split(';').filter(Boolean);
  if (!parts.some(x => x.toLowerCase() === dir.toLowerCase())) {
    run('reg.exe', ['add', 'HKCU\\Environment', '/v', 'Path', '/t', 'REG_EXPAND_SZ', '/d', [...parts, dir].join(';'), '/f']);
  }
  process.env.PATH = (process.env.PATH || '') + ';' + dir;
}
async function installTunnelClient() {
  console.log('\n[FENNARK] Fetching official OpenAI Secure MCP Tunnel release metadata...');
  const response = await fetch('https://api.github.com/repos/openai/tunnel-client/releases/latest', {
    headers: { 'user-agent': 'Fennark-PC-Bridge-Installer', 'accept': 'application/vnd.github+json' }
  });
  if (!response.ok) throw new Error('GitHub release lookup failed: HTTP ' + response.status);
  const release = await response.json();
  const arch = process.arch === 'arm64' ? 'arm64' : 'amd64';
  const asset = (release.assets || []).find(x => new RegExp('^tunnel-client-v.*-windows-' + arch + '\\.zip$').test(x.name));
  if (!asset) throw new Error('No Windows ' + arch + ' tunnel-client archive found in latest release.');
  const expected = String(asset.digest || '').replace(/^sha256:/i, '').toLowerCase();
  if (!/^[a-f0-9]{64}$/.test(expected)) throw new Error('GitHub did not provide a valid SHA-256 digest; refusing unverified download.');
  const toolsDir = path.join(ROOT, 'tools');
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fennark-tunnel-'));
  try {
    const archive = path.join(tempDir, asset.name);
    await download(asset.browser_download_url, archive);
    const actual = crypto.createHash('sha256').update(fs.readFileSync(archive)).digest('hex');
    if (actual !== expected) throw new Error('Tunnel-client SHA-256 mismatch. Archive rejected.');
    const unpacked = path.join(tempDir, 'unpacked');
    fs.mkdirSync(unpacked, { recursive: true });
    run('tar.exe', ['-xf', archive, '-C', unpacked]);
    const findExe = dir => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isFile() && entry.name.toLowerCase() === 'tunnel-client.exe') return full;
        if (entry.isDirectory()) { const found = findExe(full); if (found) return found; }
      }
      return null;
    };
    const exe = findExe(unpacked);
    if (!exe) throw new Error('Verified archive did not contain tunnel-client.exe.');
    fs.mkdirSync(toolsDir, { recursive: true });
    fs.copyFileSync(exe, path.join(toolsDir, 'tunnel-client.exe'));
    console.log('[FENNARK] Installed and verified ' + release.tag_name + '.');
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}
async function main() {
  console.log('\n====================================');
  console.log(' FENNARK PC BRIDGE - NODE INSTALLER');
  console.log('====================================\n');
  if (process.versions.node.split('.')[0] < 20) throw new Error('Node.js 20 or newer is required. Install from https://nodejs.org/.');
  if (!isWin) throw new Error('This installer currently targets Windows 10/11.');
  if (!commandExists('git')) throw new Error('Git for Windows is required. Install it from https://git-scm.com/download/win/.');
  console.log('[FENNARK] Node.js ' + process.version + ' detected.');
  if (fs.existsSync(path.join(ROOT, '.git'))) {
    run('git', ['-C', ROOT, 'pull', '--ff-only']);
  } else {
    fs.mkdirSync(path.dirname(ROOT), { recursive: true });
    if (fs.existsSync(ROOT)) throw new Error('Install folder exists but is not a Git repository: ' + ROOT);
    run('git', ['clone', REPO, ROOT]);
  }
  if (fs.existsSync(path.join(ROOT, 'node_modules', '@modelcontextprotocol', 'sdk'))) {
    console.log('\n[FENNARK] Dependencies already installed; skipping npm install.');
  } else {
    run('npm', ['install', '--omit=dev'], { cwd: ROOT });
  }
  console.log('\n[FENNARK] Checking dependency security (no forced upgrades)...');
  const audit = spawnSync(process.execPath, [npmCliPath(), 'audit', '--omit=dev'], { cwd: ROOT, stdio: 'inherit' });
  if (audit.error) console.warn('[FENNARK] Could not launch npm audit: ' + audit.error.message);
  if (audit.status !== 0) console.warn('[FENNARK] npm audit reports advisories. Not applying --force; inspect with npm audit.');
  await installTunnelClient();
  run('npm', ['run', 'install:clients'], { cwd: ROOT });
  spawnSync('schtasks.exe', ['/Delete', '/TN', 'FennarkPCBridgeDashboard', '/F'], { stdio: 'ignore' });
  fs.mkdirSync(BIN, { recursive: true });
  const shim = path.join(BIN, 'fennark.cmd');
  fs.writeFileSync(shim, '@echo off\r\nnode "' + path.join(ROOT, 'src', 'cli.js') + '" %*\r\n', 'ascii');
  addUserPath(BIN);
  console.log('\n[FENNARK] Installation complete.');
  console.log('[FENNARK] No browser was opened. No dashboard task was created.');
  console.log('[FENNARK] Open a NEW CMD window later and type: fennark');
  console.log('[FENNARK] Launching terminal control center now...\n');
  run('node', [path.join(ROOT, 'src', 'cli.js')]);
}
main().catch(error => {
  console.error('\n[FENNARK] INSTALL FAILED: ' + error.message);
  console.error('Fix the reported prerequisite/network issue and rerun the installer.');
  process.exitCode = 1;
});
