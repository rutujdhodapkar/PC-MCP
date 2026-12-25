import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import os from 'node:os';

const root = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.FENNARK_DASHBOARD_PORT || 4317);
const clientsScript = path.join(root, 'connect-clients.js');
const page = fs.readFileSync(path.join(root, 'ui', 'index.html'));
const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${port}`);
  if (req.method === 'GET' && url.pathname === '/') {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); return res.end(page);
  }
  if (req.method === 'GET' && url.pathname === '/api/status') {
    res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ platform: os.platform(), node: process.version, localOnly: true, clients: ['Claude Desktop', 'Cursor'] }));
  }
  if (req.method === 'POST' && url.pathname === '/api/connect/local') {
    const child = spawn(process.execPath, [clientsScript], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }); let out = '', err = '';
    child.stdout.on('data', b => out += b); child.stderr.on('data', b => err += b);
    child.on('close', code => { res.writeHead(code === 0 ? 200 : 500, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok: code === 0, output: out, error: err })); });
    return;
  }
  res.writeHead(404); res.end('Not found');
});
server.listen(port, '127.0.0.1', () => console.log(`Fennark PC Bridge dashboard: http://127.0.0.1:${port}`));
