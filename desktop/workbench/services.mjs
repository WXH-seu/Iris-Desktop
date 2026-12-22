import {historyStore} from '../../services/history.mjs';
import {settings,resolvePaths,readVoice} from '../../core/environment.mjs';
import {inspect,memoryCheck} from '../../services/health.mjs';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {execFile,spawn} from 'node:child_process';
import {promisify} from 'node:util';
import {randomUUID,createHash} from 'node:crypto';
import net from 'node:net';
import {IrisBackend} from '../backend.mjs';
import {RoutingStore} from '../../harness/routing.mjs';
import {readSettings,saveSettings} from '../../harness/group-followup.mjs';
import {validateSettings} from '../control-server.mjs';

export const root=fileURLToPath(new URL('../',import.meta.url));
const base=path.join(os.homedir(),'.openclaw');
const file=path.join(base,'openclaw.json');
const json=p=>JSON.parse(fs.readFileSync(p,'utf8').replace(/^\uFEFF/,''));
const config=()=>json(file);
const backend=new IrisBackend(),routing=new RoutingStore();
const prefFile=path.resolve(root,'../tts-prefs.json');
const dataFolder=path.join(base,'state','iris-workbench');
const runFile=promisify(execFile);
const allowedRoles=['SOUL.md','IDENTITY.md','CHARACTER_CANON.md','USER.md'];
const hash=s=>createHash('sha256').update(s).digest('hex');
const safeRead=(f,fallback=null)=>{try{return f();}catch{return fallback;}};
function write(p,contents){
 const tmp=p+'.'+randomUUID()+'.tmp';
 fs.writeFileSync(tmp,contents,{flag:'wx',mode:0o600});
 fs.renameSync(tmp,p);
}
export function roleFiles(directory,store){
 return (action,{name,text,version,backup}={})=>{
  if(!allowedRoles.includes(name))throw Error('请选择角色文件');
  const p=path.join(directory,name),folder=path.join(store,'backups',name);
  if(!fs.existsSync(p)&&name!=='CHARACTER_CANON.md')throw Error('当前角色目录中未找到 '+name);
  const exists=fs.existsSync(p);
  if(exists&&fs.lstatSync(p).isSymbolicLink())throw Error('请在角色目录直接编辑此链接文件');
  const old=exists?fs.readFileSync(p,'utf8'):'',stamp=exists?hash(old):'absent';
  const list=()=>fs.existsSync(folder)?fs.readdirSync(folder).filter(n=>/^\d{13}-[a-f0-9]{8}\.md$/.test(n)).sort().reverse():[];
  if(action==='role')return {text:old,version:stamp,backups:list(),exists};
  if(action==='preview'){
   if(!list().includes(backup))throw Error('备份已不存在');
   return {text:fs.readFileSync(path.join(folder,backup),'utf8')};
  }
  if(action!=='save'||typeof text!=='string'||text.length>1000000)throw Error('角色内容无效');
  if(version!==stamp)throw Error('文件已在其他位置修改，请先保留草稿并重新加载');
  if(text!==old){
   fs.mkdirSync(folder,{recursive:true});
   if(exists)fs.writeFileSync(path.join(folder,Date.now()+'-'+stamp.slice(0,8)+'.md'),old,{flag:'wx',mode:0o600});
   if(exists)write(p,text);else fs.writeFileSync(p,text,{flag:'wx',mode:0o600});
  }
  return {version:hash(text),backups:list()};
 };
}
function ping(port){
 return new Promise(resolve=>{
  const client=net.createConnection({host:'127.0.0.1',port});
  const finish=v=>{client.destroy();resolve(v);};
  client.setTimeout(1800,()=>finish(null));client.on('error',()=>finish(false));client.once('connect',()=>finish(true));
 });
}
const node=path.join(process.env.ProgramFiles??'C:/Program Files','nodejs/node.exe');
const cli=path.join(process.env.APPDATA,'npm/node_modules/openclaw/openclaw.mjs');
async function exec(exe,args,timeout=15000){
 const {stdout}=await runFile(exe,args,{windowsHide:true,timeout,maxBuffer:4*1024*1024});return stdout;
}
async function command(args,timeout){
 try{return await exec(node,[cli,...args],timeout);}
 catch{throw Error('OpenClaw 未完成操作，请在诊断页检查网关和日志');}
}
async function qqStatus(){
 try{
  const result=JSON.parse(await command(['gateway','call','channels.status','--json','--timeout','5000']));
  const channel=result.channelAccounts?.qqbot?.[0]??result.channels?.qqbot;
  return channel?.connected??null;
 }catch{return null;}
}
async function pet(action,value){
 let d;
 try{d=json(path.join(base,'state','iris-desktop','control.json'));}catch{throw Error('桌宠未启动');}
 if(d.service!=='iris-desktop-control'||!Number.isInteger(d.port)||d.port<1||d.port>65535||!/^[a-f0-9]{64}$/.test(d.token))throw Error('桌宠控制入口无效');
 const response=await fetch('http://127.0.0.1:'+d.port+(action?'/action':'/state'),{
  headers:{Authorization:'Bearer '+d.token,'Content-Type':'application/json'},
  method:action?'POST':'GET',body:action?JSON.stringify({action,value}):undefined,
  redirect:'error',signal:AbortSignal.timeout(!action?3000:action==='speak'?130000:65000)
 }).catch(()=>{throw Error('桌宠暂时无法连接');});
 const reply=await response.json();
 if(!response.ok)throw Error(reply.error??'桌宠操作失败');
 return reply;
}
export async function current(){
 const [p,voice]=await Promise.all([pet().catch(()=>({running:false})),backend.refreshVoiceState()]);
 const gpu=p.resources?.latest?.devices?.[0]??voice.resources?.devices?.[0];
 return {pet:p,voice:{ready:voice.ready,loaded:voice.loaded,state:voice.lifecycle?.state,mode:voice.lifecycle?.mode,voice:voice.voice,engine:voice.desktop_engine,engines:voice.engines,loadedEngine:voice.loaded_engine,fallback:voice.fallback},gpu:gpu?{used:gpu.usedMiB??gpu.used_mib,total:gpu.totalMiB??gpu.total_mib}:null};
}
export async function status(){
 const cfg=safeRead(config,{});
 const gateway=await ping(cfg.gateway?.port??18789);
 const model=cfg.agents?.defaults?.model;
 return {gateway,qq:gateway?await qqStatus():null,model:(typeof model==='string'?model:model?.primary)??'未配置',
  route:safeRead(()=>routing.global()),follow:safeRead(()=>readSettings()),auto:safeRead(()=>json(prefFile).tts.auto)};
}
const runKey='HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
const entries={pet:'IrisDesktopPet',app:'IrisWorkbench'};
// Preserve manual startup and unrelated triggers when changing logon behavior.
async function agentLogon(enabled){
 const ps=winExe('WindowsPowerShell\\v1.0\\powershell');
 const args=["$ErrorActionPreference='Stop'",
  "$job=Get-ScheduledTask -TaskName 'OpenClaw Gateway' -TaskPath '\\'",
  "$logon=@($job.Triggers | Where-Object {$_.CimClass.CimClassName -eq 'MSFT_TaskLogonTrigger'})",
  "if($logon.Count -ne 1){throw 'No unique logon trigger'}"];
 if(typeof enabled==='boolean'){
  args.push(enabled?'$logon[0].Enabled=$true':'$logon[0].Enabled=$false',
   'Set-ScheduledTask -InputObject $job | Out-Null');
 }
 args.push('$logon[0].Enabled');
 const output=await exec(ps,['-NoProfile','-NonInteractive','-Command',args.join('; ')]);
 return /^true$/i.test(output.trim())?true:/^false$/i.test(output.trim())?false:null;
}
const winExe=name=>path.join(process.env.SystemRoot,'System32',name+'.exe');
async function startupState(){
 const one=async key=>{
  if(key==='agent'){
   try{
    return await agentLogon();

   }catch{return null;}
  }
  try{await exec(winExe('reg'),['query',runKey,'/v',entries[key]]);return true;}catch(e){return e.code===1?false:null;}
 };
 const [agent,pet,app]=await Promise.all(['agent','pet','app'].map(one));
 return {agent,pet,app};
}
async function startup({key,enabled}){
 if(typeof enabled!=='boolean'||!['agent','app','pet'].includes(key))throw Error('启动项无效');
 try{
  if(key==='agent')await agentLogon(enabled);
  else{
   const cmd='"'+process.execPath+'" "'+path.resolve(root,key==='app'?'workbench':'.')+'"'+(key==='app'?' --tray':'');
   await exec(winExe('reg'),enabled?['add',runKey,'/v',entries[key],'/t','REG_SZ','/d',cmd,'/f']:['delete',runKey,'/v',entries[key],'/f']);
  }
 }catch{throw Error('启动项更新失败，请检查权限和原有任务');}
 const state=await startupState();
 if(state[key]!==enabled)throw Error('未能确认启动项变化');
 return state;
}
const petControls=['settings','skin','motion','idle','show','hide','quit','top','clickThrough','panel','resetPosition','resetCamera','engine','greet','speak','stopAudio','abort','chat','query','diagnostics','retryModel','reconnect'];
export async function call(action,v){
 switch(action){
  case 'current':return current();
  case 'doctor':{
   const [{pet},{gateway,qq}]=await Promise.all([current(),status()]);
   const voice=backend.voiceState;
   const cfg=settings(),paths=resolvePaths(cfg);
   return {copies:historyStore().list(),rows:inspect({pet,voice,gateway,qq,cfg,paths,workspace:safeRead(()=>config().agents.defaults.workspace)}),cfg,paths};
  }
  case 'historyCopy':return historyStore().backup();
  case 'historyRestore':{
   const file=path.join(base,'state/iris-desktop/control.json');
   if(fs.existsSync(file)){
    const pid=json(file).pid;
    if(!Number.isInteger(pid)||pid<=0)throw Error('无法确认桌宠状态');
    try{process.kill(pid,0);throw Error('请先从托盘退出桌宠，再恢复历史');}
    catch(e){if(e.code!=='ESRCH')throw e;}
   }
   historyStore().restore(v);return true;
  }
  case 'memoryCheck':return memoryCheck();
  case 'status':return status();
  case 'startupState':return startupState();
  case 'startup':return startup(v);
  case 'role':case 'save':case 'preview':return roleFiles(config().agents.defaults.workspace,dataFolder)(action,v);
  case 'route':return routing.setGlobal(v);
  case 'follow':return saveSettings({enabled:v.enabled,windowSeconds:v.windowSeconds});
  case 'auto':{
   if(typeof v!=='boolean')throw Error('无效开关');
   if(v)await backend.voiceEndpoint.ensure(readVoice(),true);
   const prefs=json(prefFile);prefs.tts.auto=v?'always':'off';write(prefFile,JSON.stringify(prefs,null,2));return prefs.tts.auto;
  }
  case 'desktopEngine':{
   if(!['cosy','qwen','cosy14','qwen14','cosyFit','qwenFit','gpt'].includes(v))throw Error('不支持的语音引擎');
   const status=await backend.voiceEndpoint.ensure(readVoice(),true);
   if(!Array.isArray(status.engines))throw Error('请先重启旧版语音服务');
   if(!status.engines.includes(v))throw Error('引擎尚未安装或文件不完整');
   const saved=await backend.voiceControl('engine',{engine:v});
   return saved.desktop_engine;
  }
  case 'voiceStart':await backend.voiceEndpoint.ensure(readVoice(),true);return true;
  case 'warmup':case 'unload':case 'policy':
   if(action==='policy'&&!['eco','fast','balanced'].includes(v))throw Error('语音模式无效');
   await backend.voiceControl(action,action==='policy'?{mode:v}:{});return true;
  case 'petStart':{
   if((await pet().catch(()=>null))?.running)return pet('show');
   const child=spawn(process.execPath,[path.resolve(root)],{cwd:root,windowsHide:true,detached:true,stdio:'ignore'});
   child.unref();return new Promise((resolve,reject)=>{child.once('spawn',()=>resolve(true));child.once('error',reject);});
  }
  case 'pet':
   if(!petControls.includes(v.key))throw Error('不支持的操作');
   return (await pet(v.key,v.key==='settings'?validateSettings(v.value):v.value)).result;
  case 'gateway':
   if(!['start','stop','restart'].includes(v))throw Error('网关操作无效');
   await command(['gateway',v],60000);return true;
  case 'probe':{
   const result=JSON.parse(await command(['models','status','--probe','--json'],75000));
   const probes=result.auth?.probes?.results??[];
   if(!probes.length)throw Error('未返回模型检测结果');
   return probes.some(p=>p.status==='ok'&&(!p.provider||result.resolvedDefault?.startsWith(p.provider+'/')));
  }
  case 'export':{
   const {gateway,qq}=await status(),{pet,voice}=await current();
   const dir=path.join(dataFolder,'reports');fs.mkdirSync(dir,{recursive:true});
   const p=path.join(dir,'iris-'+Date.now()+'.json');
   write(p,JSON.stringify({checks:inspect({pet,voice,gateway,qq,workspace:safeRead(()=>config().agents.defaults.workspace)}),at:new Date().toISOString(),gateway,qq,pet:!!pet.running,voice:voice.ready,modelLoaded:voice.loaded},null,2));return p;
  }
  default:throw Error('无效操作');
 }
}
export function location(key){
 const dirs={config:base,workspace:safeRead(()=>config().agents.defaults.workspace),logs:path.join(base,'logs'),models:path.join(root,'models'),reports:path.join(dataFolder,'reports')};
 if(!Object.hasOwn(dirs,key)||!dirs[key]||!fs.existsSync(dirs[key]))throw Error('目录不存在');
 return dirs[key];
}
