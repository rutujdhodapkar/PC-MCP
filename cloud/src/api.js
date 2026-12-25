import http from 'node:http';
import { randomBytes, timingSafeEqual, createHash } from 'node:crypto';
import { CosmosClient } from '@azure/cosmos';

const port = Number(process.env.PORT || 8080);
const endpoint = process.env.COSMOS_ENDPOINT;
const key = process.env.COSMOS_KEY;
const databaseName = process.env.COSMOS_DATABASE || 'fennark';
const containerName = process.env.COSMOS_CONTAINER || 'devices';
const maxBody = 64 * 1024;

if (!endpoint || !key) {
  console.error('COSMOS_ENDPOINT and COSMOS_KEY are required.');
  process.exit(1);
}

const cosmos = new CosmosClient({ endpoint, key });
const container = cosmos.database(databaseName).container(containerName);

const json = (res, status, body) => {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
};
const readBody = req => new Promise((resolve, reject) => {
  let raw = '';
  req.on('data', chunk => {
    raw += chunk;
    if (raw.length > maxBody) { reject(new Error('Request body too large.')); req.destroy(); }
  });
  req.on('end', () => {
    try { resolve(raw ? JSON.parse(raw) : {}); }
    catch { reject(new Error('Invalid JSON.')); }
  });
  req.on('error', reject);
});
const digest = value => createHash('sha256').update(value).digest('hex');
const safeEqual = (a, b) => {
  const aa = Buffer.from(String(a)); const bb = Buffer.from(String(b));
  return aa.length === bb.length && timingSafeEqual(aa, bb);
};
const bearer = req => {
  const value = req.headers.authorization || '';
  return value.startsWith('Bearer ') ? value.slice(7) : '';
};
const authenticateDevice = async req => {
  const id = req.headers['x-fennark-device-id'];
  const token = bearer(req);
  if (typeof id !== 'string' || !token) return null;
  try {
    const { resource } = await container.item(id, id).read();
    if (!resource || resource.kind !== 'device' || resource.revokedAt) return null;
    if (!safeEqual(resource.tokenHash, digest(token))) return null;
    return resource;
  } catch { return null; }
};

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', 'http://localhost');
    if (req.method === 'GET' && url.pathname === '/healthz') return json(res, 200, { ok: true, service: 'fennark-pc-bridge-cloud' });

    if (req.method === 'POST' && url.pathname === '/v1/agent/heartbeat') {
      const device = await authenticateDevice(req);
      if (!device) return json(res, 401, { error: 'unauthorized_device' });
      const body = await readBody(req);
      const now = new Date().toISOString();
      const next = {
        ...device,
        lastSeenAt: now,
        status: 'online',
        machine: {
          hostname: String(body.hostname || device.machine?.hostname || 'unknown').slice(0, 128),
          platform: String(body.platform || 'win32').slice(0, 32),
          agentVersion: String(body.agentVersion || 'unknown').slice(0, 32)
        }
      };
      await container.item(device.id, device.id).replace(next);
      return json(res, 200, { ok: true, serverTime: now });
    }

    if (req.method === 'POST' && url.pathname === '/v1/agent/next-command') {
      const device = await authenticateDevice(req);
      if (!device) return json(res, 401, { error: 'unauthorized_device' });
      const query = {
        query: 'SELECT TOP 1 * FROM c WHERE c.kind = @kind AND c.deviceId = @deviceId AND c.status = @status ORDER BY c.createdAt',
        parameters: [
          { name: '@kind', value: 'command' },
          { name: '@deviceId', value: device.id },
          { name: '@status', value: 'approved' }
        ]
      };
      const { resources } = await container.items.query(query, { partitionKey: device.id }).fetchAll();
      const command = resources[0];
      if (!command) return json(res, 200, { command: null });
      const claimed = { ...command, status: 'running', startedAt: new Date().toISOString() };
      await container.item(command.id, command.deviceId).replace(claimed);
      return json(res, 200, { command: { id: command.id, command: command.command, timeoutSeconds: command.timeoutSeconds } });
    }

    if (req.method === 'POST' && url.pathname.startsWith('/v1/agent/commands/') && url.pathname.endsWith('/result')) {
      const device = await authenticateDevice(req);
      if (!device) return json(res, 401, { error: 'unauthorized_device' });
      const id = url.pathname.split('/')[4];
      const body = await readBody(req);
      const { resource } = await container.item(id, device.id).read();
      if (!resource || resource.kind !== 'command' || resource.deviceId !== device.id || resource.status !== 'running') {
        return json(res, 404, { error: 'command_not_found_or_not_running' });
      }
      const result = {
        ...resource,
        status: 'completed',
        completedAt: new Date().toISOString(),
        result: {
          exitCode: Number.isInteger(body.exitCode) ? body.exitCode : 1,
          stdout: String(body.stdout || '').slice(0, 30000),
          stderr: String(body.stderr || '').slice(0, 30000),
          timedOut: Boolean(body.timedOut)
        }
      };
      await container.item(id, device.id).replace(result);
      return json(res, 200, { ok: true });
    }

    return json(res, 404, { error: 'not_found' });
  } catch (error) {
    console.error('request_failed', error?.message || 'unknown');
    return json(res, 500, { error: 'internal_error' });
  }
});

server.listen(port, '0.0.0.0', () => console.log(`Fennark cloud control plane listening on ${port}`));
