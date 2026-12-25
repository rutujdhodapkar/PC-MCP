import http from 'node:http';
import { randomBytes, createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { CosmosClient } from '@azure/cosmos';

const env = process.env;
const port = Number(env.PORT || 8080);
const endpoint = env.COSMOS_ENDPOINT, key = env.COSMOS_KEY;
const databaseName = env.COSMOS_DATABASE || 'fennark';
const containerName = env.COSMOS_CONTAINER || 'devices';
const googleClientId = env.GOOGLE_CLIENT_ID, googleClientSecret = env.GOOGLE_CLIENT_SECRET;
const redirectUri = env.GOOGLE_REDIRECT_URI;
const sessionKey = env.FENNARK_SESSION_SIGNING_KEY;
const publicBase = (env.FENNARK_PUBLIC_BASE_URL || '').replace(/\/$/, '');
const secure = env.NODE_ENV === 'production';
const maxBody = 64 * 1024;
if (!endpoint || !key) throw new Error('COSMOS_ENDPOINT and COSMOS_KEY are required');
if (!sessionKey || sessionKey.length < 32) throw new Error('FENNARK_SESSION_SIGNING_KEY must be at least 32 characters');
const cosmos = new CosmosClient({ endpoint, key });
const container = cosmos.database(databaseName).container(containerName);

const json = (res, status, body, headers = {}) => { res.writeHead(status, { 'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff',...headers }); res.end(JSON.stringify(body)); };
const redirect = (res, location) => { res.writeHead(302,{location,'cache-control':'no-store'}); res.end(); };
const bodyOf = req => new Promise((resolve,reject) => {
 let raw=''; req.on('data',c=>{raw+=c; if(raw.length>maxBody){reject(Object.assign(new Error('body_too_large'),{status:413})); req.pause();}});
 req.on('end',()=>{try{resolve(raw?JSON.parse(raw):{});}catch{reject(Object.assign(new Error('invalid_json'),{status:400}));}});
 req.on('error',reject);
});
const hash = s => createHash('sha256').update(String(s)).digest('hex');
const eq = (a,b) => { const x=Buffer.from(String(a||'')), y=Buffer.from(String(b||'')); return x.length===y.length && timingSafeEqual(x,y); };
const id = (prefix='') => prefix+randomBytes(18).toString('base64url');
const tokenFor = (payload, ttl=3600*8) => { const p=Buffer.from(JSON.stringify({...payload,iat:Date.now(),exp:Date.now()+ttl*1000})).toString('base64url'); const sig=createHmac('sha256',sessionKey).update(p).digest('base64url'); return p+'.'+sig; };
const verifyToken = token => { try { const [p,s]=String(token).split('.'); const expected=createHmac('sha256',sessionKey).update(p).digest('base64url'); if(!eq(s,expected)) return null; const v=JSON.parse(Buffer.from(p,'base64url').toString()); return v.exp>Date.now()?v:null; } catch{return null;} };
const bearer = req => (req.headers.authorization||'').startsWith('Bearer ')?req.headers.authorization.slice(7):'';
const userOf = req => verifyToken(bearer(req));
const read = async (docId, pk) => { try { return (await container.item(docId,pk).read()).resource || null; } catch(e){ if(e.code===404)return null; throw e; } };
const put = doc => container.items.upsert(doc);
const deviceAuth = async req => {
 const deviceId=req.headers['x-fennark-device-id'], token=bearer(req);
 if(typeof deviceId!=='string'||!token)return null;
 const d=await read(deviceId,deviceId);
 return d?.kind==='device'&&!d.revokedAt&&eq(d.tokenHash,hash(token))?d:null;
};
const requireUser = req => { const u=userOf(req); return u?.sub?u:null; };
const ownerDevice = async (deviceId, user) => { const d=await read(deviceId,deviceId); return d?.kind==='device'&&d.ownerId===user.sub&&!d.revokedAt?d:null; };
const audit = async (ownerId, action, detail={}) => put({id:id('audit_'),pk:ownerId,kind:'audit',ownerId,action,detail,at:new Date().toISOString()});
const tools = [
 {name:'pc_list_devices',description:'List PCs linked to the signed-in Fennark account and their last heartbeat.',inputSchema:{type:'object',properties:{},additionalProperties:false}},
 {name:'pc_request_command',description:'Create a PowerShell command request. It remains pending until the account owner explicitly approves it.',inputSchema:{type:'object',properties:{deviceId:{type:'string'},command:{type:'string'},timeoutSeconds:{type:'integer',minimum:1,maximum:120}},required:['deviceId','command'],additionalProperties:false}},
 {name:'pc_approve_command',description:'Explicitly approve a pending command for a PC. Approval authorizes execution on that PC as its logged-in Windows user.',inputSchema:{type:'object',properties:{commandId:{type:'string'},deviceId:{type:'string'}},required:['commandId','deviceId'],additionalProperties:false}},
 {name:'pc_reject_command',description:'Reject a pending command.',inputSchema:{type:'object',properties:{commandId:{type:'string'},deviceId:{type:'string'}},required:['commandId','deviceId'],additionalProperties:false}},
 {name:'pc_get_command',description:'Get the status and output of a command belonging to your PC.',inputSchema:{type:'object',properties:{commandId:{type:'string'},deviceId:{type:'string'}},required:['commandId','deviceId'],additionalProperties:false}},
 {name:'pc_revoke_device',description:'Immediately revoke a linked PC credential so that PC can no longer heartbeat or receive commands.',inputSchema:{type:'object',properties:{deviceId:{type:'string'}},required:['deviceId'],additionalProperties:false}}
];
async function callTool(name,args,user){
 if(name==='pc_list_devices'){
  const {resources=[]}=await container.items.query({query:'SELECT * FROM c WHERE c.kind = @kind AND c.ownerId = @owner',parameters:[{name:'@kind',value:'device'},{name:'@owner',value:user.sub}]}).fetchAll();
  return resources.map(d=>({deviceId:d.id,name:d.name||d.machine?.hostname||d.id,status:d.lastSeenAt&&Date.now()-Date.parse(d.lastSeenAt)<45000?'online':'offline',lastSeenAt:d.lastSeenAt||null,machine:d.machine||null,revoked:Boolean(d.revokedAt)}));
 }
 const deviceId=String(args.deviceId||''); const device=await ownerDevice(deviceId,user); if(!device)throw Object.assign(new Error('device_not_found'),{status:404});
 if(name==='pc_revoke_device'){await container.item(device.id,device.id).replace({...device,revokedAt:new Date().toISOString(),status:'revoked'});await audit(user.sub,'device_revoked',{deviceId});return {deviceId,status:'revoked'};}
 if(name==='pc_request_command'){
  const command=String(args.command||''); if(!command.trim()||command.length>12000)throw Object.assign(new Error('command_length_invalid'),{status:400});
  const doc={id:id('cmd_'),pk:deviceId,kind:'command',deviceId,ownerId:user.sub,command,status:'pending',timeoutSeconds:Math.min(120,Math.max(1,Number(args.timeoutSeconds)||30)),createdAt:new Date().toISOString(),expiresAt:new Date(Date.now()+10*60*1000).toISOString()};
  await put(doc); await audit(user.sub,'command_requested',{deviceId,commandId:doc.id}); return {commandId:doc.id,status:'pending',message:'Approval required. The agent will not execute this command until pc_approve_command is called.'};
 }
 const command=await read(String(args.commandId||''),deviceId);
 if(!command||command.kind!=='command'||command.ownerId!==user.sub)throw Object.assign(new Error('command_not_found'),{status:404});
 if(name==='pc_approve_command'){
  if(command.status!=='pending'||Date.parse(command.expiresAt)<Date.now())throw Object.assign(new Error('command_not_approvable'),{status:409});
  const next={...command,status:'approved',approvedAt:new Date().toISOString(),approvedBy:user.sub};
  try{await container.item(command.id,deviceId).replace(next,{accessCondition:{type:'IfMatch',condition:command._etag}});}catch(e){if(e.code===412)throw Object.assign(new Error('command_state_changed'),{status:409});throw e;} await audit(user.sub,'command_approved',{deviceId,commandId:command.id}); return {commandId:command.id,status:'approved'};
 }
 if(name==='pc_reject_command'){
  if(command.status!=='pending')throw Object.assign(new Error('command_not_rejectable'),{status:409});
  try{await container.item(command.id,deviceId).replace({...command,status:'rejected',rejectedAt:new Date().toISOString()},{accessCondition:{type:'IfMatch',condition:command._etag}});}catch(e){if(e.code===412)throw Object.assign(new Error('command_state_changed'),{status:409});throw e;} await audit(user.sub,'command_rejected',{deviceId,commandId:command.id}); return {commandId:command.id,status:'rejected'};
 }
 if(name==='pc_get_command')return {commandId:command.id,status:command.status,createdAt:command.createdAt,completedAt:command.completedAt||null,result:command.result||null};
 throw Object.assign(new Error('unknown_tool'),{status:404});
}
const server=http.createServer(async(req,res)=>{
 try{
  const url=new URL(req.url||'/', 'http://localhost');
  if(req.method==='GET'&&url.pathname==='/healthz')return json(res,200,{ok:true,service:'fennark-pc-bridge'});
  // This is a Google sign-in bootstrap, not an OAuth authorization server for third-party MCP clients. The MCP bearer token is copied manually from the sign-in page.
  if(req.method==='GET'&&url.pathname==='/auth/google/start'){
   if(!googleClientId||!googleClientSecret||!redirectUri)return json(res,503,{error:'google_oauth_not_configured'});
   const state=id('st_'); const verifier=id(); await put({id:state,pk:state,kind:'oauth_state',verifier,createdAt:Date.now()});
   const challenge=createHash('sha256').update(verifier).digest('base64url');
   const target=new URL('https://accounts.google.com/o/oauth2/v2/auth'); target.search=new URLSearchParams({client_id:googleClientId,redirect_uri:redirectUri,response_type:'code',scope:'openid email profile',state,code_challenge:challenge,code_challenge_method:'S256',access_type:'online',prompt:'select_account'}).toString();
   return redirect(res,target.toString());
  }
  if(req.method==='GET'&&url.pathname==='/auth/google/callback'){
   const state=url.searchParams.get('state'),code=url.searchParams.get('code'); const saved=state?await read(state,state):null;
   if(!saved||saved.kind!=='oauth_state'||Date.now()-saved.createdAt>600000||!code)return json(res,400,{error:'oauth_state_invalid'});
   await container.item(state,state).delete();
   const form=new URLSearchParams({code,client_id:googleClientId,client_secret:googleClientSecret,redirect_uri:redirectUri,grant_type:'authorization_code',code_verifier:saved.verifier});
   const exchange=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:form});
   if(!exchange.ok)return json(res,401,{error:'google_exchange_failed'});
   const tokens=await exchange.json(); const info=await fetch('https://openidconnect.googleapis.com/v1/userinfo',{headers:{authorization:'Bearer '+tokens.access_token}});
   if(!info.ok)return json(res,401,{error:'google_profile_failed'});
   const profile=await info.json(); if(!profile.sub||!profile.email_verified)return json(res,403,{error:'verified_google_email_required'});
   const account={id:profile.sub,pk:profile.sub,kind:'account',email:profile.email,name:profile.name||'',updatedAt:new Date().toISOString()}; await put(account);
   const session=tokenFor({sub:profile.sub,email:profile.email});
   res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store','content-security-policy':"default-src 'none'; style-src 'unsafe-inline';",'x-content-type-options':'nosniff'});
   return res.end('<!doctype html><meta name="viewport" content="width=device-width"><title>Fennark sign-in</title><h2>Fennark sign-in successful</h2><p>Copy this access token into your MCP client configuration. Treat it like a password.</p><textarea readonly style="width:95%;height:8em">'+session.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))+'</textarea><p>Token expires in 8 hours. Do not share it.</p>');
  }
  if(req.method==='POST'&&url.pathname==='/v1/device-pair-codes'){
   const user=requireUser(req); if(!user)return json(res,401,{error:'unauthorized'});
   const code=randomBytes(6).toString('hex').toUpperCase(); await put({id:code,pk:code,kind:'pair_code',ownerId:user.sub,expiresAt:Date.now()+5*60*1000,used:false});
   return json(res,201,{code,expiresInSeconds:300,instructions:'Run the agent with this one-time code; it expires in five minutes.'});
  }
  if(req.method==='POST'&&url.pathname==='/v1/agent/pair'){
   const body=await bodyOf(req),code=String(body.code||'').toUpperCase(); const pair=await read(code,code);
   if(!pair||pair.kind!=='pair_code'||pair.used||pair.expiresAt<Date.now())return json(res,400,{error:'pair_code_invalid_or_expired'});
   const deviceId=id('pc_'),deviceToken=randomBytes(32).toString('base64url');
   const device={id:deviceId,pk:deviceId,kind:'device',deviceId,ownerId:pair.ownerId,tokenHash:hash(deviceToken),name:String(body.hostname||'Windows PC').slice(0,128),machine:{hostname:String(body.hostname||'unknown').slice(0,128),platform:'win32',agentVersion:String(body.agentVersion||'0.1.0')},createdAt:new Date().toISOString(),status:'offline'};
   try { await container.item(pair.id,pair.pk).replace({...pair,used:true},{accessCondition:{type:'IfMatch',condition:pair._etag}}); } catch { return json(res,409,{error:'pair_code_already_used'}); } await put(device);
   return json(res,201,{deviceId,deviceToken,gatewayUrl:publicBase,warning:'Store this token securely. It is shown only once.'});
  }
  if(req.method==='POST'&&url.pathname.startsWith('/v1/agent/')){
   const device=await deviceAuth(req); if(!device)return json(res,401,{error:'unauthorized_device'});
   if(url.pathname==='/v1/agent/heartbeat'){
    const b=await bodyOf(req),now=new Date().toISOString(); try { await container.item(device.id,device.id).replace({...device,lastSeenAt:now,status:'online',machine:{hostname:String(b.hostname||device.name).slice(0,128),platform:String(b.platform||'win32').slice(0,32),agentVersion:String(b.agentVersion||'unknown').slice(0,32)}},{accessCondition:{type:'IfMatch',condition:device._etag}}); } catch(e) { if(e.code===412)return json(res,401,{error:'device_revoked_or_changed'}); throw e; }
    return json(res,200,{ok:true,serverTime:now});
   }
   if(url.pathname==='/v1/agent/next-command'){
    const q={query:'SELECT TOP 1 * FROM c WHERE c.kind=@kind AND c.deviceId=@deviceId AND c.status=@status AND c.expiresAt>@now ORDER BY c.createdAt',parameters:[{name:'@kind',value:'command'},{name:'@deviceId',value:device.id},{name:'@status',value:'approved'},{name:'@now',value:new Date().toISOString()}]};
    const {resources=[]}=await container.items.query(q,{partitionKey:device.id}).fetchAll(); const command=resources[0]; if(!command)return json(res,200,{command:null});
    const claimed={...command,status:'running',startedAt:new Date().toISOString()}; try { await container.item(command.id,device.id).replace(claimed,{accessCondition:{type:'IfMatch',condition:command._etag}}); } catch(e) { if(e.code===412)return json(res,200,{command:null}); throw e; }
    return json(res,200,{command:{id:command.id,command:command.command,timeoutSeconds:command.timeoutSeconds}});
   }
   const match=url.pathname.match(/^\/v1\/agent\/commands\/([A-Za-z0-9_-]+)\/result$/);
   if(req.method==='POST'&&match){const b=await bodyOf(req),command=await read(match[1],device.id);if(!command||command.kind!=='command'||command.status!=='running')return json(res,404,{error:'command_not_running'});await container.item(command.id,device.id).replace({...command,status:'completed',completedAt:new Date().toISOString(),result:{exitCode:Number.isInteger(b.exitCode)?b.exitCode:1,stdout:String(b.stdout||'').slice(0,30000),stderr:String(b.stderr||'').slice(0,30000),timedOut:Boolean(b.timedOut)}});return json(res,200,{ok:true});}
  }
  if(req.method==='POST'&&url.pathname==='/mcp'){
   const user=requireUser(req); if(!user)return json(res,401,{error:'unauthorized',message:'Sign in through /auth/google/start and use the returned bearer token.'},{'www-authenticate':'Bearer'});
   const b=await bodyOf(req); const rpc=b.jsonrpc==='2.0'?b:null;if(!rpc)return json(res,400,{error:'invalid_jsonrpc'});
   if(rpc.method==='initialize')return json(res,200,{jsonrpc:'2.0',id:rpc.id,result:{protocolVersion:'2025-03-26',capabilities:{tools:{}},serverInfo:{name:'fennark-pc-bridge',version:'0.2.0'}}});
   if(rpc.method==='notifications/initialized')return res.writeHead(202).end();
   if(rpc.method==='ping')return json(res,200,{jsonrpc:'2.0',id:rpc.id,result:{}});
   if(rpc.method==='tools/list')return json(res,200,{jsonrpc:'2.0',id:rpc.id,result:{tools}});
   if(rpc.method==='tools/call'){
    const name=rpc.params?.name,args=rpc.params?.arguments||{};
    try{const result=await callTool(name,args,user);return json(res,200,{jsonrpc:'2.0',id:rpc.id,result:{content:[{type:'text',text:JSON.stringify(result)}],structuredContent:result,isError:false}});}
    catch(e){return json(res,200,{jsonrpc:'2.0',id:rpc.id,result:{content:[{type:'text',text:e.message||'tool_error'}],isError:true}});}
   }
   return json(res,200,{jsonrpc:'2.0',id:rpc.id,error:{code:-32601,message:'Method not found'}});
  }
  return json(res,404,{error:'not_found'});
 }catch(e){console.error('request_failed',e?.message||'unknown');return json(res,e.status||500,{error:e.status?e.message:'internal_error'});}
});
server.listen(port,'0.0.0.0',()=>console.log('Fennark PC Bridge listening on '+port));
