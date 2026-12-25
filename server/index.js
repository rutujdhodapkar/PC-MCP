import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { ListToolsRequestSchema, CallToolRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { spawn } from 'node:child_process';
import os from 'node:os';

const server = new Server({ name: 'fennark-pc-bridge', version: '0.2.0' }, { capabilities: { tools: {} } });
const allowed = new Set(['whoami','hostname','systeminfo','ipconfig','Get-ComputerInfo','Get-Process','Get-Service','Get-Volume','Get-PhysicalDisk','Get-CimInstance Win32_OperatingSystem','Get-CimInstance Win32_ComputerSystem']);
function runPowerShell(command, timeoutMs=15000) {
  return new Promise((resolve) => {
    const child = spawn('powershell.exe', ['-NoLogo','-NoProfile','-NonInteractive','-Command', command], { windowsHide: true });
    let out='', err='', settled=false;
    const finish = value => { if (settled) return; settled=true; clearTimeout(timer); resolve(value); };
    const timer=setTimeout(()=>{ child.kill(); finish({stdout:out,stderr:err+'\nTimed out',code:124}); }, timeoutMs);
    child.stdout.on('data',d=>out+=d.toString()); child.stderr.on('data',d=>err+=d.toString());
    child.on('close',code=>finish({stdout:out,stderr:err,code}));
    child.on('error',e=>finish({stdout:out,stderr:String(e),code:1}));
  });
}
server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: [
  { name:'pc_status', description:'Return basic local machine and operating-system information.', inputSchema:{type:'object',properties:{},additionalProperties:false} },
  { name:'pc_list_processes', description:'List running processes, sorted by CPU time.', inputSchema:{type:'object',properties:{limit:{type:'integer',minimum:1,maximum:50,default:20}},additionalProperties:false} },
  { name:'pc_run_safe_diagnostic', description:'Run one exact allowlisted, read-only Windows diagnostic command. Arbitrary shell commands, file writes, installs, and elevation are not supported.', inputSchema:{type:'object',properties:{command:{type:'string',enum:[...allowed]}},required:['command'],additionalProperties:false} }
] }));
server.setRequestHandler(CallToolRequestSchema, async (req) => {
  const {name, arguments:args={}}=req.params;
  let result;
  if(name==='pc_status') result=JSON.stringify({hostname:os.hostname(),platform:os.platform(),release:os.release(),arch:os.arch(),username:os.userInfo().username,cpu:os.cpus()[0]?.model,memoryTotal:os.totalmem(),memoryFree:os.freemem()},null,2);
  else if(name==='pc_list_processes') {
    const n=Math.min(50,Math.max(1,Number(args.limit)||20));
    const r=await runPowerShell(`Get-Process | Sort-Object CPU -Descending | Select-Object -First ${n} ProcessName,Id,CPU,WorkingSet64 | Format-Table -AutoSize | Out-String -Width 220`); result=r.stdout||r.stderr;
  } else if(name==='pc_run_safe_diagnostic' && allowed.has(args.command)) {
    const r=await runPowerShell(args.command); result=`exit=${r.code}\n${r.stdout}\n${r.stderr}`;
  } else throw new Error('Tool or command not allowed.');
  return {content:[{type:'text',text:String(result)}]};
});
const transport=new StdioServerTransport(); await server.connect(transport);
