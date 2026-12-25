export const VERSION = '0.2.0';
export const MAX_OUTPUT = 30000;
export const HEARTBEAT_MS = 15000;
export const POLL_MS = 2500;
export function validateConfig({gatewayUrl,deviceId,deviceToken}) {
 if(typeof gatewayUrl!=='string'||!gatewayUrl.startsWith('https://'))throw new Error('FENNARK_GATEWAY_URL must use HTTPS');
 if(!deviceId||!deviceToken)throw new Error('Device ID and token are required');
 return {base:gatewayUrl.replace(/\/$/,'')};
}
export function appendBounded(current,chunk,max=MAX_OUTPUT) { return (current+String(chunk)).slice(0,max); }
export function normalizeTimeout(value) { return Math.min(120,Math.max(1,Number(value)||30)); }
export function isCommandEnvelope(value) { return Boolean(value&&typeof value.id==='string'&&typeof value.command==='string'&&value.command.length>0&&value.command.length<=12000); }
