import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';import {randomUUID} from 'node:crypto';
import {DeepSeekHarness} from '@deepseek-ai/dsh-sdk-client';
import {ownerIdentity,ownerId,classifyTask,safeMetrics,writeIntents} from './policy.mjs';
import {MemoryPolicyStore} from './memory-policy.mjs';
const root=path.dirname(fileURLToPath(import.meta.url));
const openclaw=path.join(process.env.APPDATA,'npm/node_modules/openclaw');
function atomic(file,value){fs.mkdirSync(path.dirname(file),{recursive:true});const tmp=file+'.tmp';fs.writeFileSync(tmp,typeof value==='string'?value:JSON.stringify(value,null,2),{mode:0o600});fs.renameSync(tmp,file);}
function persona(workspace,privateContext=true){
 const parts=['你是伊利斯 Iris，继续遵守以下人设，使用中文交流。普通聊天简洁自然，不提框架或开发工具。游戏事实必须使用 pgr 工具。没有字段、隐私限制、网络失败或榜单未找到 UID 时立即说明，不猜测。未知段位与 Huaxu 编号的映射需要询问用户，不枚举分区。一次普通查询通常最多两次调用，已有结果即回答。用户只是聊天或询问角色故事时不必查询账号。仅用户明确要求时绑定/解绑或保存快照。时间直接引用程序的北京时间字段。请勿把榜单队伍称为满配。你没有文件、系统命令、主动发消息或定时任务工具，需要这些功能时告知用户切换“原有完整功能”。不要假装执行了不可用操作。'];
 for(const name of ['SOUL.md','IDENTITY.md','CHARACTER_CANON.md',...(privateContext?['USER.md']:[])]){const p=path.join(workspace,name);if(fs.existsSync(p))parts.push(`\n--- ${name} ---\n`+fs.readFileSync(p,'utf8'));}
 return parts.join('\n');
}
export async function resolveCredentials(cfg){
 if(typeof cfg.models?.providers?.deepseek?.apiKey==='string')return cfg.models.providers.deepseek.apiKey;
 const {resolveApiKeyForProvider}=await import(pathToFileURL(path.join(openclaw,'dist/plugin-sdk/provider-auth-runtime.js')));
 const auth=await resolveApiKeyForProvider({provider:'deepseek',cfg,agentDir:path.join(os.homedir(),'.openclaw/agents/main/agent')});
 if(!auth?.apiKey)throw Error('无法读取 Iris 现有 DeepSeek 凭据');return auth.apiKey;
}
export class DshEngine {
 constructor({identity,desktopExpression,stateDir=path.join(os.homedir(),'.openclaw/state/iris-harness'),databasePath=path.join(os.homedir(),'.openclaw/state/iris-pgr/data.sqlite'),onEvent=()=>{},credentials,memoryStore=new MemoryPolicyStore()}={}){
  this.identity=ownerIdentity(identity);
  this.desktopExpression=this.identity.messageChannel==='webchat'&&this.identity.sessionKey==='agent:main:iris-desktop'?desktopExpression:null;
  this.owner=ownerId(this.identity);this.home=path.join(stateDir,this.owner);this.databasePath=databasePath;this.onEvent=onEvent;this.credentials=credentials;this.ready=false;this.previousTask='chat';this.active=null;this.generation=0;
  this.memoryPolicy=memoryStore.get(this.identity);
  this.sessionId='iris-'+this.owner;this.contextPath=path.join(this.home,'request.json');this.personaPath=path.join(this.home,'persona.md');this.patchPath=path.join(this.home,'iris.patch.json');this.chatPath=path.join(this.home,'chat.json');
  try{this.messages=JSON.parse(fs.readFileSync(this.chatPath,'utf8'));}catch{this.messages=[];}
 }
 context(requestId= 'prepare',task='chat',writes={}){return {version:1,requestId,identity:this.identity,databasePath:this.databasePath,personaPath:this.personaPath,task,writes};}
 async connect(){
  if(this.ready)return true;if(this.connecting)return this.connecting;
  this.connecting=this.start().finally(()=>this.connecting=null);return this.connecting;
 }
 async start(){
  const startingRun=this.active,generation=this.generation;
  const cfg=JSON.parse(fs.readFileSync(path.join(os.homedir(),'.openclaw/openclaw.json'),'utf8'));const key=this.credentials??await resolveCredentials(cfg);
  if(startingRun?.cancelled||generation!==this.generation)throw Error('已停止');
  const workspace=cfg.agents.defaults.workspace;atomic(this.personaPath,persona(workspace,['webchat','internal','cli'].includes(this.identity.messageChannel))+(this.desktopExpression?'\n'+this.desktopExpression.instruction:''));atomic(this.contextPath,this.context());
  const disabled=['persistent-bash','persistent-pwsh','terminal-bash','terminal-pwsh','pty','tool-fs','tool-working-directory','plugin-package-inventory-deepseek'];
  const patches=disabled.map(id=>({id,disabled:true}));
  if(this.memoryPolicy.compaction)patches.push({id:'compaction-basic',config:this.memoryPolicy.compaction});
  patches.push({id:'session-log-deepseek',config:{enabled:false}},{id:'llm-deepseek',config:{apiKeyEnv:'DEEPSEEK_API_KEY',reasoningEffort:'low',maxTokens:2048,streamIdleTimeoutMs:30000}},{id:'system-prompt',config:{includeHarnessIdentity:false,includeRuntimeContext:false,personaPrefix:''}},{id:'sessions',config:{root:path.join(this.home,'sessions'),compression:'none'}},{insert:[{id:'iris-companion',name:path.join(root,'iris-plugin.mjs')}]});atomic(this.patchPath,patches);
  const env={};for(const k of ['SystemRoot','WINDIR','PATH','PATHEXT','TEMP','TMP','USERPROFILE','HOMEDRIVE','HOMEPATH','APPDATA','LOCALAPPDATA','COMSPEC'])if(process.env[k])env[k]=process.env[k];
  const node=process.versions.electron?'C:/Program Files/nodejs/node.exe':process.execPath;
  Object.assign(env,{DEEPSEEK_API_KEY:key,IRIS_HARNESS_CONTEXT:this.contextPath,ELECTRON_RUN_AS_NODE:'1',IRIS_NODE_RUNTIME:node});
  this.harness=new DeepSeekHarness({dshBin:path.join(root,'node-launch.mjs'),profile:'sdk-minimal',patches:[this.patchPath],dshHome:this.home,processCwd:root,cwd:workspace,provider:'deepseek-official',model:'deepseek-flash',reasoningEffort:'low',maxTokens:2048,env,initializeTimeoutMs:45000,requestTimeoutMs:95000,shutdownTimeoutMs:1000,disposeEofGraceMs:2000,disposeGraceMs:1500});
  try{await this.harness.start();if(startingRun?.cancelled||generation!==this.generation)throw Error('已停止');const sessions=path.join(this.home,'sessions');const saved=fs.existsSync(sessions)&&fs.readdirSync(sessions,{withFileTypes:true}).some(e=>e.isDirectory()&&fs.existsSync(path.join(sessions,e.name,this.sessionId)));if(saved)await this.harness.resumeSession(this.sessionId);if(generation!==this.generation)throw Error('已停止');this.ready=true;return true;}catch(e){await this.harness?.close().catch(()=>{});this.harness=null;throw e;}
 }
 async run(text,{signal,timeoutMs=90000}={}){
  if(typeof text!=='string'||!text.trim()||text.length>10000)throw Error('请输入 1～10000 字');
  if(this.active)throw Error('上一条仍在处理，请先停止或等待完成');
  const active=this.active={id:randomUUID(),cancelled:false};const start=Date.now();let timer,abort;
  try{
   const cancelled=new Promise((_,reject)=>{abort=()=>{active.cancelled=true;this.harness?.close().catch(()=>{});reject(Error(signal?.aborted?'已停止':'处理超时，请稍后重试'));};timer=setTimeout(abort,timeoutMs);signal?.addEventListener('abort',abort,{once:true});if(signal?.aborted)abort();});
   await Promise.race([this.connect(),cancelled]);if(active.cancelled||signal?.aborted)throw Error('已停止');
   const task=classifyTask(text,this.previousTask);if(task==='command')throw Error('/pgr 应由固定查询程序处理');this.previousTask=task;
   atomic(this.contextPath,this.context(active.id,task,writeIntents(text)));this.messages.push({role:'user',content:[{type:'text',text}],at:Date.now()});this.persistHistory();
   const result=await Promise.race([this.harness.run(text,{sessionId:this.sessionId,onNotification:n=>{if(n.method==='session.event'){const e=n.params.event;if(e.type==='tool/call')this.onEvent({event:'tool',name:e.data.name,requestId:active.id});}}}),cancelled]);
   const terminal=result.events.filter(e=>e.type==='turn/end').at(-1)?.data?.reason;
   if(terminal?.kind==='error')throw Error(terminal.error?.message??'模型请求失败，请稍后重试');
   if(!result.finalResponse)throw Error('处理已停止或达到查询次数限制，请缩小查询范围后重试');
   const {text:answer,cue}=this.desktopExpression?.parse(result.finalResponse)??{text:result.finalResponse};
   this.messages.push({role:'assistant',content:[{type:'text',text:answer}],at:Date.now()});this.persistHistory();
   const metrics={engine:'dsh',version:'0.2.1-rc.2',task,seconds:(Date.now()-start)/1000,...safeMetrics(result.events)};this.metrics=metrics;
   fs.appendFileSync(path.join(this.home,'metrics.jsonl'),JSON.stringify({at:new Date().toISOString(),requestId:active.id,...metrics})+'\n');return {text:answer,metrics,events:result.events,...(cue?{cue}:{})};
  }catch(error){
   // A failed request is never replayed automatically. Retire a possibly dead
   // transport so the next user request can restore the persisted session.
   if(!active.cancelled){await this.harness?.close().catch(()=>{});this.ready=false;this.harness=null;}
   throw error;
  }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);if(active.cancelled){await this.harness?.close().catch(()=>{});await this.connecting?.catch(()=>{});this.ready=false;this.harness=null;}if(this.active===active)this.active=null;}
 }
 async cancel(){if(!this.active)return;this.active.cancelled=true;await this.harness?.close();this.harness=null;this.ready=false;}
 persistHistory(){this.messages=this.messages.slice(-this.memoryPolicy.storedMessages);atomic(this.chatPath,this.messages);}
 history(){return {messages:this.messages.slice(-this.memoryPolicy.visibleMessages)};}
 async close(){this.generation++;if(this.active)this.active.cancelled=true;await this.harness?.close();await this.connecting?.catch(()=>{});this.harness=null;this.ready=false;}
}
