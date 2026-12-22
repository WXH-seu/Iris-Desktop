import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';

export const home=fileURLToPath(new URL('../',import.meta.url));
export const configFile=path.join(home,'iris.local.json');
const pathKeys=['python','gpt','assets'];
export const readJson=p=>JSON.parse(fs.readFileSync(p,'utf8').replace(/^\uFEFF/,''));
export function normalize(input,{portable=false}={}){
 if(!input||typeof input!=='object'||Array.isArray(input)||![1,2].includes(input.version??1))throw Error('不支持的配置版本');
 const data={version:2};
 for(const key of ['adaptive','pgr','harness']){
  const value=input[key]??true;
  if(typeof value!=='boolean')throw Error('配置开关无效');
  data[key]=value;
 }
 if(!portable)for(const key of pathKeys){
  const p=input[key]??input.paths?.[key];
  if(!p)continue;
  if(typeof p!=='string'||!path.isAbsolute(p)||/^[/\\]{2}/.test(p))throw Error('仅支持本机绝对路径');
  data[key]=path.normalize(p);
 }
 return data;
}
export function settings(){
 if(!fs.existsSync(configFile))return normalize({});
 try{return normalize(readJson(configFile));}catch{throw Error('iris.local.json 损坏或版本不支持，请恢复备份');}
}
export function saveLocal(value){
 const next=normalize(value),tmp=configFile+'.'+randomUUID()+'.tmp';
 if(fs.existsSync(configFile))fs.copyFileSync(configFile,configFile+'.bak');
 fs.writeFileSync(tmp,JSON.stringify(next,null,2),{mode:0o600,flag:'wx'});
 fs.renameSync(tmp,configFile);
 return next;
}
export function resolvePaths(cfg=settings()){
 const join=path.join;
 const candidates=[cfg.python,process.env.IRIS_PYTHON,
  ...['miniforge3','miniconda3','anaconda3'].map(d=>join(os.homedir(),d,'envs/GPTSoVits/python.exe')),
  join(home,'.venv/Scripts/python.exe'),process.env.CONDA_PREFIX&&join(process.env.CONDA_PREFIX,'python.exe')].filter(Boolean);
 const python=cfg.python||process.env.IRIS_PYTHON||candidates.find(p=>fs.existsSync(p))||candidates[0];
 const roots=[path.resolve(home,'../..'),path.resolve(home,'..'),path.resolve(home,'../GPT-SoVITS')];
 const gpt=cfg.gpt||process.env.IRIS_GPT_SOVITS_ROOT||roots.find(p=>fs.existsSync(join(p,'GPT_SoVITS/TTS_infer_pack/TTS.py')))||roots[0];
 return {python,gpt,assets:cfg.assets||join(home,'desktop/assets')};
}
let cachedCredential;
export function readVoice(){
 let v;
 try{v=readJson(path.join(home,'voice.json'));}catch{throw Error('请检查项目根目录的 voice.json 是否存在且格式正确');}
 if(v.host!=='127.0.0.1'||!Number.isInteger(v.port)||v.port<1||v.port>65535||!v.model||!v.voice)throw Error('请检查 voice.json 的本机地址、端口和模型名称');
 if(!v.api_key&&v.credential_id){
  const python=resolvePaths().python;
  if(cachedCredential?.id===v.credential_id&&cachedCredential.python===python&&Date.now()<cachedCredential.until){
   v.api_key=cachedCredential.value;return v;
  }
  try{v.api_key=execFileSync(python,[path.join(home,'services/credential.py'),'read'],{encoding:'utf8',windowsHide:true,timeout:4000,stdio:['ignore','pipe','ignore']});}
  catch{throw Error('无法读取 Windows 凭据，请检查当前账户和 Python 环境');}
  if(v.api_key)cachedCredential={id:v.credential_id,value:v.api_key,python,until:Date.now()+60000};
 }
 if(!v.api_key)throw Error('请配置本机语音密钥');
 return v;
}
export function resourcePath(folder,relative){
 if(!/^[a-z0-9_/ .-]+\.(json|glb)$/i.test(relative)||relative.split('/').some(v=>!v||v==='..'))return null;
 try{
  const base=fs.realpathSync(folder),file=fs.realpathSync(path.resolve(base,relative));
  return file.startsWith(base+path.sep)?file:null;
 }catch{return null;}
}
