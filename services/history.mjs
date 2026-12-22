import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {randomUUID} from 'node:crypto';
import {ownerId} from '../harness/policy.mjs';

const desktop=ownerId({agentId:'main',messageChannel:'webchat',sessionKey:'agent:main:iris-desktop'});
export function historyStore(state=path.join(os.homedir(),'.openclaw/state')){
 const dir=path.join(state,'iris-harness',desktop),chat=path.join(dir,'chat.json');
 const folder=path.join(state,'iris-workbench/backups/desktop-history');
 function read(file){
  const stat=fs.lstatSync(file);
  if(!stat.isFile()||stat.size>20*1024**2)throw Error('桌面历史文件无效');
  const value=JSON.parse(fs.readFileSync(file,'utf8'));
  if(!Array.isArray(value)||!value.every(m=>['assistant','user'].includes(m?.role)&&Array.isArray(m.content)&&m.content.every(p=>p?.type==='text'&&typeof p.text==='string')))throw Error('历史记录格式不兼容');
  return JSON.stringify(value);
 }
 function list(){return fs.existsSync(folder)?fs.readdirSync(folder).filter(n=>/^\d{13}-[a-f0-9]{8}\.json$/.test(n)).sort().reverse():[];}
 function backup(){
  if(!fs.existsSync(chat))throw Error('暂无 DSH 桌面历史');
  const text=read(chat);
  fs.mkdirSync(folder,{recursive:true});
  const name=Date.now()+'-'+randomUUID().slice(0,8)+'.json';
  fs.writeFileSync(path.join(folder,name),text,{mode:0o600,flag:'wx'});
  return name;
 }
 function restore(name){
  if(!list().includes(name))throw Error('备份不存在');
  const text=read(path.join(folder,name));
  fs.mkdirSync(dir,{recursive:true});
  if(fs.existsSync(chat))backup();
  const temp=chat+'.'+randomUUID()+'.tmp';
  fs.writeFileSync(temp,text,{mode:0o600,flag:'wx'});
  fs.renameSync(temp,chat);
 }
 return {list,backup,restore};
}
