import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {ownerId} from './policy.mjs';

export const modeLabel=mode=>mode==='dsh'?'Iris 新版':'原有完整功能';
const validate=mode=>{if(!['dsh','openclaw'].includes(mode))throw Error('聊天方式无效');return mode;};
// Separate files keep console default updates independent of personal overrides.
export class RoutingStore {
 constructor(directory=path.join(os.homedir(),'.openclaw/state/iris-harness-routing')){this.directory=directory;}
 read(file){try{const data=JSON.parse(fs.readFileSync(file,'utf8'));return validate(data.mode);}catch(e){if(e.code==='ENOENT')return null;throw Error('聊天切换设置无法读取，请在本机控制台检查');}}
 write(file,mode){validate(mode);fs.mkdirSync(path.dirname(file),{recursive:true});const temp=file+'.'+randomUUID()+'.tmp';try{fs.writeFileSync(temp,JSON.stringify({mode},null,2),{mode:0o600});fs.renameSync(temp,file);}finally{fs.rmSync(temp,{force:true});}return mode;}
 global(){return this.read(path.join(this.directory,'qq-default.json'))??'dsh';}
 setGlobal(mode){return this.write(path.join(this.directory,'qq-default.json'),mode);}
 ownerFile(identity){return path.join(this.directory,'owners',ownerId(identity)+'.json');}
 selection(identity){const override=this.read(this.ownerFile(identity));const defaultMode=this.global();return {mode:override??defaultMode,override,defaultMode};}
 setOwner(identity,mode){const file=this.ownerFile(identity);if(mode==='default')fs.rmSync(file,{force:true});else this.write(file,mode);return this.selection(identity);}
}
