import {toneOptions} from './delivery.mjs';
import http from 'node:http';
import {randomBytes,timingSafeEqual} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export async function createControlServer({directory,getState,execute}) {
 const token=randomBytes(32).toString('hex');
 const server=http.createServer(async(req,res)=>{
  res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','no-store');
  const reply=(code,value)=>{res.writeHead(code);res.end(JSON.stringify(value));};
  const auth=Buffer.from(req.headers.authorization??''),expected=Buffer.from(`Bearer ${token}`);
  // Browser pages have no access: no CORS, no cookies, reject browser Origin, random per-process key.
  if(req.headers.origin||auth.length!==expected.length||!timingSafeEqual(auth,expected))return reply(403,{error:'未授权的控制请求'});
  try{
   if(req.method==='GET'&&req.url==='/state')return reply(200,await getState());
   if(req.method!=='POST'||req.url!=='/action')return reply(404,{error:'无此控制接口'});
   if(!req.headers['content-type']?.startsWith('application/json'))return reply(415,{error:'需要 JSON'});
   let body='';for await(const part of req){body+=part;if(Buffer.byteLength(body)>40000)return reply(413,{error:'请求过长'});}
   const data=JSON.parse(body);if(typeof data.action!=='string')return reply(400,{error:'缺少操作名称'});
   const result=await execute(data.action,data.value);reply(200,{ok:true,result,state:await getState()});
  }catch(e){reply(400,{error:e.message});}
 });
 server.requestTimeout=130000;
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 fs.mkdirSync(directory,{recursive:true});const discovery=path.join(directory,'control.json');
 fs.writeFileSync(discovery,JSON.stringify({service:'iris-desktop-control',port:server.address().port,token,pid:process.pid}),{mode:0o600});
 return {close(){server.closeAllConnections();server.close();try{const current=JSON.parse(fs.readFileSync(discovery,'utf8'));if(current.token===token)fs.unlinkSync(discovery);}catch{}}};
}

export function validateSettings(input){
 if(!input||typeof input!=='object'||Array.isArray(input))throw Error('设置格式无效');
 const bounds={scale:[65,135],volume:[0,1],speed:[.25,2],fps:[15,60],idleFps:[1,30]};const clean={};
 for(const [key,value]of Object.entries(input)){
  if(key in bounds){const [min,max]=bounds[key];if(typeof value!=='number'||!Number.isFinite(value)||value<min||value>max)throw Error(`${({scale:'大小',volume:'音量',speed:'动作速度',fps:'帧率',idleFps:'待机帧率'})[key]}须在 ${min}～${max} 之间`);clean[key]=value;}
  else if(['voice','paused','effects','selenaHD','lipSync','emotions','naturalIdle','followPointer','gestures','tapFeedback','footLock'].includes(key)){if(typeof value!=='boolean')throw Error(`${key} 必须是开关`);clean[key]=value;}
  else if(key==='voiceTone'){
   if(typeof value!=='string'||!Object.hasOwn(toneOptions,value))throw Error('语气设置无效');
   clean[key]=value;
  }
  else if(key==='behaviorMode'){if(!['off','normal','active'].includes(value))throw Error('互动模式无效');clean[key]=value;}
  else if(key==='lighting'){if(!['daylight','sunset','moon','auto','classic'].includes(value))throw Error('光照选项无效');clean[key]=value;}
  else if(key==='dynamics'){if(!['natural','gentle','off'].includes(value))throw Error('物理选项无效');clean[key]=value;}
  else if(key==='quality'){if(!['low','balanced','high'].includes(value))throw Error('画质选项无效');clean[key]=value;}
  else if(key==='profile'){if(!['companion','gaming','focus','custom'].includes(value))throw Error('场景选项无效');clean[key]=value;}
  else if(key==='skin'){if(typeof value!=='string'||!/^q?r5sailinna[a-z0-9]+$/i.test(value))throw Error('无效形象');clean[key]=value;}
  else throw Error(`不支持的设置：${key}`);
 }return clean;
}
