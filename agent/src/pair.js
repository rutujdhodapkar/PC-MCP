import os from 'node:os';

const base=(process.env.FENNARK_GATEWAY_URL||'').replace(/\/$/,'');
const code=(process.env.FENNARK_PAIR_CODE||'').trim();
if(!base.startsWith('https://')||!code){console.error('Set FENNARK_GATEWAY_URL and FENNARK_PAIR_CODE manually.');process.exit(1);}
const response=await fetch(base+'/v1/agent/pair',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({code,hostname:os.hostname(),agentVersion:'0.2.0'}),signal:AbortSignal.timeout(15000)});
const data=await response.json();
if(!response.ok){console.error('Pairing failed:',data.error||response.status);process.exit(1);}
console.log('\nPairing successful. Save these values manually; the device token is shown only once.\n');
console.log('FENNARK_GATEWAY_URL='+data.gatewayUrl);
console.log('FENNARK_DEVICE_ID='+data.deviceId);
console.log('FENNARK_DEVICE_TOKEN='+data.deviceToken);
console.log('\nThen set all three environment variables and run: npm run agent\n');
