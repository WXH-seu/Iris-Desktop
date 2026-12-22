import {spawn} from 'node:child_process';
import {resolvePaths} from '../core/environment.mjs';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {setTimeout as sleep} from 'node:timers/promises';

const service=fileURLToPath(new URL('../voice_service.py',import.meta.url));
function launch(port){
 const {python,gpt}=resolvePaths();
 if(!fs.existsSync(python))throw Error('未找到 Python，请到工作台的诊断与记录中选择解释器');
 const worker=spawn(python,[service,'--background'],{
  cwd:path.dirname(service),env:{...process.env,IRIS_GPT_SOVITS_ROOT:gpt,IRIS_VOICE_PORT:String(port)},
  stdio:'ignore',windowsHide:true,detached:true
 });
 worker.unref();
 return new Promise((resolve,reject)=>{
  worker.once('error',()=>reject(Error('无法启动语音服务，请检查 GPTSoVits 环境中的 python.exe')));
  worker.once('spawn',()=>resolve(worker));
 });
}

function address(port){
 if(!Number.isInteger(port)||port<1||port>65535)throw Error('本地语音端口配置无效');
 return 'http://127.0.0.1:'+port;
}

export class VoiceEndpoint {
 constructor({start=launch,request=fetch}={}){
  this.start=start;this.request=request;this.starting=new Map();
 }
 // Only a refused TCP connection means the listener is absent. Never restart
 // a busy or misconfigured service, or resend a POST after an ambiguous error.
 async probe(voice,retry=true){
  let response;
  try{
   response=await this.request(address(voice.port)+'/health',{signal:AbortSignal.timeout(3000),redirect:'error'});
  }catch(error){
   if(error.cause?.code==='ECONNREFUSED')return null;
   if(retry&&['ECONNRESET','UND_ERR_SOCKET'].includes(error.cause?.code)){
    await sleep(180);return this.probe(voice,false);
   }
   throw Error('语音服务暂时没有响应，请稍后重试');
  }
  const status=response.ok?await response.json().catch(()=>null):null;
  if(status?.service!=='iris-voice')throw Error('端口 '+voice.port+' 未返回 Iris 语音服务状态，请检查端口占用');
  if(status.model!==voice.model||status.voice!==voice.voice)throw Error('运行中的语音模型与 voice.json 不一致，请检查语音服务配置');
  return status;
 }
 async boot(voice){
  const child=await this.start(voice.port);
  const until=Date.now()+20000;
  do{
   await sleep(300);
   const status=await this.probe(voice);
   if(status)return status;
   if(child.exitCode!=null)throw Error('语音服务启动失败，请检查 integrations/iris/logs/service.log');
  }while(Date.now()<until);
  throw Error('语音服务启动超时，请检查 integrations/iris/logs/service.log');
 }
 async ensure(voice,allowStart){
  const status=await this.probe(voice);
  if(status)return status;
  if(!allowStart)throw Error('语音服务未运行');
  if(!this.starting.has(voice.port)){
   const pending=this.boot(voice).finally(()=>this.starting.delete(voice.port));
   this.starting.set(voice.port,pending);
  }
  return this.starting.get(voice.port);
 }
 async post(voice,route,body,signal){
  signal.throwIfAborted();
  await this.ensure(voice,route==='/v1/audio/speech'||['warmup','policy'].includes(body.action));
  signal.throwIfAborted();
  try{
   return await this.request(address(voice.port)+route,{
    method:'POST',redirect:'error',signal,
    headers:{'Content-Type':'application/json',Authorization:'Bearer '+voice.api_key},
    body:JSON.stringify(body)
   });
  }catch(error){
   if(signal.aborted)throw Error(signal.reason?.name==='TimeoutError'?'语音生成超时，请检查模型加载和显存占用':'朗读已取消');
   throw Error('语音服务连接中断，请重试。若反复发生，请检查 integrations/iris/logs/service.log');
  }
 }
}
