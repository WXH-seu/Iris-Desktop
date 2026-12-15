import fs from 'node:fs';import path from 'node:path';import os from 'node:os';import {randomUUID} from 'node:crypto';
import {ownerId} from './policy.mjs';
export const isPrivateQQ=identity=>identity.messageChannel==='qqbot'&&/^agent:[^:]+:qqbot:(?:direct|dm|c2c):/.test(identity.sessionKey);
export const normalPolicy=Object.freeze({mode:'normal',storedMessages:120,visibleMessages:60,compaction:null});
export const extendedPolicy=Object.freeze({mode:'extended',storedMessages:2000,visibleMessages:200,compaction:Object.freeze({thresholdRatio:0.9,retainRatio:0.5})});
export class MemoryPolicyStore{
 constructor(directory=path.join(os.homedir(),'.openclaw/state/iris-memory-policy')){this.directory=directory;}
 file(identity){return path.join(this.directory,ownerId(identity)+'.json');}
 get(identity){if(!isPrivateQQ(identity))return normalPolicy;try{const data=JSON.parse(fs.readFileSync(this.file(identity),'utf8'));if(!['extended','normal'].includes(data.mode))throw Error('invalid mode');return data.mode==='extended'?extendedPolicy:normalPolicy;}catch(e){if(e.code==='ENOENT')return normalPolicy;throw Error('个人记忆设置无法读取，请检查本机设置文件');}}
 set(identity,mode){if(!isPrivateQQ(identity))throw Error('请在与 Iris 的 QQ 私聊中设置个人记忆；群聊不会改变');if(!['extended','normal'].includes(mode))throw Error('记忆模式无效');const file=this.file(identity),tmp=file+'.'+randomUUID()+'.tmp';fs.mkdirSync(this.directory,{recursive:true});try{fs.writeFileSync(tmp,JSON.stringify({mode},null,2),{mode:0o600});fs.renameSync(tmp,file);}finally{fs.rmSync(tmp,{force:true});}return this.get(identity);}
}
