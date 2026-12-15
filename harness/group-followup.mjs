import fs from 'node:fs';import path from 'node:path';import os from 'node:os';import {randomUUID} from 'node:crypto';
export const directory=path.join(os.homedir(),'.openclaw/state/iris-group-followup');
export const defaults={enabled:false,windowSeconds:120,cooldownSeconds:8,maxReplies:6,revision:0};
export function readSettings(dir=directory){try{const data=JSON.parse(fs.readFileSync(path.join(dir,'settings.json'),'utf8'));return validate({...defaults,...data});}catch(e){if(e.code==='ENOENT')return {...defaults};throw e;}}
function validate(s){if(typeof s.enabled!=='boolean'||!Number.isInteger(s.windowSeconds)||s.windowSeconds<30||s.windowSeconds>600||!Number.isInteger(s.cooldownSeconds)||s.cooldownSeconds<3||s.cooldownSeconds>60||!Number.isInteger(s.maxReplies)||s.maxReplies<1||s.maxReplies>20||!Number.isInteger(s.revision)||s.revision<0)throw Error('连续聊天设置无效');return {enabled:s.enabled,windowSeconds:s.windowSeconds,cooldownSeconds:s.cooldownSeconds,maxReplies:s.maxReplies,revision:s.revision};}
function write(file,data){fs.mkdirSync(path.dirname(file),{recursive:true});const tmp=file+'.'+randomUUID()+'.tmp';try{fs.writeFileSync(tmp,JSON.stringify(data,null,2),{mode:0o600});fs.renameSync(tmp,file);}finally{fs.rmSync(tmp,{force:true});}}
export function saveSettings(update,dir=directory){const previous=readSettings(dir);const settings=validate({...previous,...update,revision:previous.revision+1});write(path.join(dir,'settings.json'),settings);return settings;}
export function status(dir=directory){let received={};try{received=JSON.parse(fs.readFileSync(path.join(dir,'received.json'),'utf8'));}catch{}return {settings:readSettings(dir),received};}
export class FollowupGate{
 constructor({settings=()=>readSettings(),now=Date.now,observe=()=>{},maxOwners=1000}={}){Object.assign(this,{settings,now,observe,maxOwners});this.leases=new Map();this.policy=null;}
 check(e){
  let s;try{s=this.settings();}catch{return {allow:false,commit(){}};}
  const policy=JSON.stringify(s);if(this.policy!==policy){this.leases.clear();this.policy=policy;}
  this.observe(e);
  const result={allow:false,commit(){}};
  if(!s.enabled||!e.sender||!e.group||e.bot||!e.authorized||e.otherMention||/^[/／]/u.test(e.text?.trim()??''))return result;
  const now=this.now(),key=JSON.stringify([e.account,e.group,e.sender]);
  for(const [k,v]of this.leases)if(v.until<=now)this.leases.delete(k);
  const lease=this.leases.get(key);
  if(e.id&&lease?.ids.has(e.id))return result;
  const explicit=e.mentioned||e.quotedBot;
  if(!explicit&&(!lease||lease.count>=s.maxReplies||now-lease.last<s.cooldownSeconds*1000))return result;
  result.allow=!explicit;
  result.commit=()=>{
   if(explicit){if(this.leases.size>=this.maxOwners&&!this.leases.has(key))this.leases.delete(this.leases.keys().next().value);this.leases.set(key,{until:now+s.windowSeconds*1000,last:now,count:0,ids:new Set(e.id?[e.id]:[])});}
   else{lease.last=now;lease.count++;if(e.id)lease.ids.add(e.id);}
  };
  return result;
 }
}
let lastWrite=0;const counts={groupMessages:0,nonMentionMessages:0};
export const groupFollowup=new FollowupGate({observe(e){counts.groupMessages++;if(!e.mentioned)counts.nonMentionMessages++;const now=Date.now();if(now-lastWrite>10000){lastWrite=now;try{write(path.join(directory,'received.json'),{...counts,at:new Date(now).toISOString(),note:'计数自本次网关启动起；普通群消息到达不代表主动消息发送权限。'});}catch{}}}});
