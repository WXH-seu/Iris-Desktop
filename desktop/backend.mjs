import {readVoice,settings} from '../core/environment.mjs';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {pathToFileURL} from 'node:url';
import {randomUUID} from 'node:crypto';
import {VoiceEndpoint} from './voice-endpoint.mjs';
import {desktopExpression} from './emotion.mjs';

export const sessionKey='agent:main:iris-desktop';
const openclaw=path.join(process.env.APPDATA,'npm/node_modules/openclaw');
export class IrisBackend {
 constructor(onEvent=()=>{},{engine='openclaw',dshOptions={}}={}){this.onEvent=onEvent;this.engine=engine;this.dshOptions=dshOptions;this.connected=false;this.connectionId=0;this.voiceEndpoint=new VoiceEndpoint();this.voiceState={ready:false,state:'checking'};}
 async connect(){
  const connectionId=++this.connectionId,valid=()=>this.connectionId===connectionId;
  if(this.engine==='dsh'&&!settings().harness)this.engine='openclaw';
  if(this.engine==='dsh'){
   if(!this.dsh){
   const {DshEngine}=await import('../harness/engine.mjs').catch(()=>{throw Error('请安装 harness 依赖，或选择原有完整功能');});
   if(!valid())return false;
   this.dsh??=new DshEngine({...this.dshOptions,desktopExpression,identity:{agentId:'main',messageChannel:'webchat',sessionKey},onEvent:e=>{if(e.event==='tool')this.onEvent({event:'agent',payload:{sessionKey,stream:'tool',data:{name:e.name,phase:'start'}}});}});
   }
   try{await this.dsh.connect();if(!valid())return false;this.connected=true;this.onEvent({event:'connection',payload:{connected:true,engine:this.engine}});return true;}catch(e){if(!valid())return false;this.connected=false;this.onEvent({event:'connection',payload:{connected:false,engine:this.engine,error:e.code==='ENOENT'?'未找到 OpenClaw 配置或运行环境，请在工作台诊断页检查':e.message}});throw e;}
  }
  this.client?.stop();this.connected=false;
  const cfg=JSON.parse(fs.readFileSync(path.join(os.homedir(),'.openclaw/openclaw.json'),'utf8'));
  const {GatewayClient}=await import(pathToFileURL(path.join(openclaw,'dist/plugin-sdk/gateway-runtime.js')));
  return new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>valid()?reject(Error('Iris 网关连接超时，请确认 OpenClaw 已启动。')):resolve(false),25000);
   this.client=new GatewayClient({url:`ws://127.0.0.1:${cfg.gateway?.port??18789}`,token:cfg.gateway?.auth?.token,password:cfg.gateway?.auth?.password,
    clientName:'cli',clientDisplayName:'Iris Desktop',clientVersion:'0.7.0',mode:'cli',role:'operator',scopes:['operator.write'],caps:['tool-events'],
    onHelloOk:()=>{clearTimeout(timer);if(!valid()){resolve(false);return;}this.connected=true;this.onEvent({event:'connection',payload:{connected:true,engine:this.engine}});resolve(true);},
    onConnectError:e=>{if(valid())this.onEvent({event:'connection',payload:{connected:false,error:e.message}});},
    onClose:()=>{if(valid()){this.connected=false;this.onEvent({event:'connection',payload:{connected:false}});}},
    onEvent:e=>{if(!valid())return;if(['chat','agent'].includes(e.event)&&e.payload?.sessionKey!==sessionKey)return;if(e.event==='chat'&&['final','error','aborted'].includes(e.payload?.state))this.legacyRunId=null;this.onEvent(e);}
   });this.client.start();
  });
 }
 async history(){return this.engine==='dsh'?this.dsh.history():this.client.request('chat.history',{sessionKey,limit:60});}
 async send(message){
  if(typeof message!=='string'||!message.trim()||message.length>10000)throw Error('请输入 1～10000 字。');if(!this.connected)throw Error('Iris 尚未连接，请先点击重连。');
  if(this.engine!=='dsh'){const result=await this.client.request('chat.send',{sessionKey,message,timeoutMs:90000,idempotencyKey:randomUUID()});this.legacyRunId=result.runId;return result;}
  if(this.run)throw Error('上一条仍在处理，请先停止或等待完成');
  const runId=randomUUID(),controller=new AbortController();this.run={runId,controller};
  this.run.promise=this.dsh.run(message,{signal:controller.signal}).then(result=>{this.lastMetrics=result.metrics;this.onEvent({event:'chat',payload:{sessionKey,runId,state:'final',cue:result.cue,message:{role:'assistant',content:[{type:'text',text:result.text}]}}});}).catch(e=>{this.onEvent({event:'chat',payload:{sessionKey,runId,state:controller.signal.aborted?'aborted':'error',errorMessage:e.message}});}).finally(()=>{if(this.run?.runId===runId)this.run=null;});
  return {runId};
 }
 async abort(){if(this.engine!=='dsh')return this.client.request('chat.abort',{sessionKey});const run=this.run;if(run){run.controller.abort();await run.promise;}return true;}
 async switchEngine(engine){if(engine==='dsh'&&!settings().harness)throw Error('请先在工作台启用 DSH');if(!['dsh','openclaw'].includes(engine))throw Error('聊天方式无效');if(this.run||this.legacyRunId)throw Error('请先等待回复完成或停止，再切换聊天方式');if(engine===this.engine&&this.connected)return true;this.connectionId++;await this.dsh?.close();this.client?.stop();this.engine=engine;this.connected=false;this.onEvent({event:'engine',payload:{engine}});return this.connect();}
 async approve(id,decision){if(!['allow-once','deny'].includes(decision))throw Error('无效审批');return this.client.request('exec.approval.resolve',{id,decision});}
 async pgr(text){
  if(!settings().pgr)throw Error('桌面固定查询已停用，请在工作台重新启用');
  if(!/^\/pgr(?:\s|$)/i.test(text))throw Error('仅支持 /pgr 固定查询。');
  const {createCommand}=await import('../pgr-plugin/commands.mjs');
  const {Store,HuaxuClient}=await import('../pgr-plugin/lib.mjs');
  this.pgrClient??=new HuaxuClient(new Store(path.join(os.homedir(),'.openclaw/state/iris-pgr/data.sqlite')));
  // Same session owner as native webchat tools; no QQ identity is reused.
  return createCommand(()=>this.pgrClient).handler({isAuthorizedSender:true,args:text.replace(/^\/pgr\s*/i,''),channel:'webchat',sessionKey});
 }
 readVoice(){return readVoice();}
 async speak(input,onChunk){
  if(typeof input!=='string'||!input.trim())throw Error('没有可朗读的文字');
  const voice=this.readVoice();
  await this.stopSpeech();const requestId=randomUUID();this.voiceRequestId=requestId;const controller=this.voiceAbort=new AbortController();
  try{
   const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(120000)]);
   const r=await this.voiceEndpoint.post(voice,'/v1/audio/speech',{
    model:voice.model,voice:voice.voice,input:input.slice(0,600),response_format:'wav',request_id:requestId,channel:'desktop',stream:!!onChunk
   },signal);
   if(!r.ok){
    const hint={400:'没有可朗读的文字或语音配置不匹配',401:'请检查本地语音凭据',409:'朗读已取消',429:'语音队列已满，请稍后重试',500:'模型加载或合成失败，请查看 integrations/iris/logs/service.log'};
    throw Error(hint[r.status]??('语音服务 HTTP '+r.status));
   }
   if(onChunk&&r.headers.get('content-type')?.startsWith('application/x-ndjson')){
    let pending='',done=false,count=0;
    for await(const bytes of r.body){
     signal.throwIfAborted();
     pending+=Buffer.from(bytes).toString('ascii');
     if(pending.length>16000000)throw Error('语音分段过大');
     const lines=pending.split('\n');pending=lines.pop();
     for(const line of lines){
      const part=JSON.parse(line);
      if(part.error)throw Error(part.error==='cancelled'?'朗读已取消':'分段合成中断，请重试');
      if(part.done){done=true;continue;}
      if(done||typeof part.wav!=='string'||!part.wav.startsWith('UklGR'))throw Error('无效的语音分段');
      onChunk(part.wav);count++;
     }
    }
    if(!count||!done||pending)throw Error('语音分段不完整');
    return null;
   }
   const audio=Buffer.from(await r.arrayBuffer());
   if(audio.length<=44||audio.toString('ascii',0,4)!=='RIFF'||audio.toString('ascii',8,12)!=='WAVE')throw Error('语音服务未返回有效的 WAV 音频');
   return audio;
  }finally{if(this.voiceRequestId===requestId)this.voiceRequestId=null;}
 }
 async voiceControl(action,extra={}){
  const voice=this.readVoice();
  const timeout=action==='warmup'?120000:action==='policy'?30000:10000;
  const r=await this.voiceEndpoint.post(voice,'/control',{action,...extra},AbortSignal.timeout(timeout));
  const data=await r.json();
  if(!r.ok)throw Error(r.status===404?'语音服务仍为旧版，请重启后启用资源控制':data.detail??'语音操作失败');
  return data;
 }
 async refreshVoiceState(){
  try{
   const voice=this.readVoice();
   const status=await this.voiceEndpoint.probe(voice);
   this.voiceState=status?{ready:true,...status}:{ready:false,state:'offline'};
  }catch(error){this.voiceState={ready:false,state:'error',error:error.message};}
  return this.voiceState;
 }
 async stopSpeech(){const id=this.voiceRequestId;this.voiceAbort?.abort();if(id){try{await this.voiceControl('cancel',{request_id:id});}catch{}}}
 stop(){this.stopSpeech();this.run?.controller.abort();this.dsh?.close().catch(()=>{});this.client?.stop();this.pgrClient?.store?.db?.close();}
}
