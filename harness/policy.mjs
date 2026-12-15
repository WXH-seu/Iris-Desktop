import {createHash} from 'node:crypto';
export const PGR_TOOLS=['pgr_player','pgr_character','pgr_compare','pgr_leaderboard','pgr_account','pgr_snapshot'];
export function ownerIdentity(identity){
 if(!identity||typeof identity.sessionKey!=='string'||!identity.sessionKey)throw Error('缺少可信会话身份');
 const channel=identity.messageChannel??'webchat';
 if(!['webchat','internal','cli'].includes(channel)&&!identity.requesterSenderId)throw Error('当前渠道缺少可信发送者身份');
 return {agentId:identity.agentId??'main',messageChannel:channel,agentAccountId:identity.agentAccountId??'default',...(identity.requesterSenderId?{requesterSenderId:identity.requesterSenderId}:{}),sessionKey:identity.sessionKey};
}
export function ownerId(identity){const i=ownerIdentity(identity);return createHash('sha256').update(JSON.stringify([i.agentId,i.messageChannel,i.agentAccountId,i.requesterSenderId??null,i.sessionKey])).digest('hex').slice(0,24);}
export function classifyTask(text,previous='chat'){
 if(/^\/pgr(?:\s|$)/i.test(text.trim()))return 'command';
 if(/战双|战区|囚笼|玩家|配装|涂装|机体|意识|共鸣|公会|排名|榜单|首领|绑定|解绑|快照|\bUID(?:\b|(?=\d))|\bpgr\b|逆冕|希声|绯耀|深红之渊|英雄区|Huaxu/i.test(text))return 'game';
 if(previous==='game'&&/^(那|再查|还有|这个|他|她|我的|其|刚才).*(分数|账号|角色|等级|装备|资料|查询|分区|怎么|呢)/.test(text.trim()))return 'game';
 return 'chat';
}
export function writeIntents(text){return {bind:/绑定|切换.{0,8}账号/.test(text)&&!/解绑|解除绑定|查看绑定|绑定信息/.test(text),unbind:/解绑|解除绑定/.test(text),snapshot:/保存|存下|留档|记录.{0,8}配装/.test(text)};}
export function mayWrite(name,args,intents={}){return name==='pgr_account'&&['bind','unbind'].includes(args?.action)?!!intents[args.action]:name==='pgr_snapshot'&&args?.action==='save'?!!intents.snapshot:true;}
const stable=value=>Array.isArray(value)?value.map(stable):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(k=>[k,stable(value[k])])):value;
export class TurnBudget {
 constructor({maxCalls=6,maxSteps=5}={}){this.maxCalls=maxCalls;this.maxSteps=maxSteps;this.requestId=null;}
 begin(id){if(id!==this.requestId){this.requestId=id;this.calls=0;this.steps=0;this.seen=new Set();}}
 step(){return ++this.steps<=this.maxSteps;}
 admit(name,args){if(!PGR_TOOLS.includes(name))return 'TOOL_NOT_ALLOWED';const key=JSON.stringify([name,stable(args??{})]);if(this.seen.has(key))return 'REPEATED_CALL';if(this.calls>=this.maxCalls)return 'TOOL_BUDGET_EXCEEDED';this.seen.add(key);this.calls++;return null;}
}
export function safeMetrics(events){const usage={inputTokens:0,outputTokens:0,cacheReadTokens:0};let requests=0;const tools=[];
 for(const e of events??[]){if(e.type==='assistant/message'||e.type==='assistant/attempt'){requests++;const u=e.data?.usage??{};usage.inputTokens+=u.inputTokens??u.input??0;usage.outputTokens+=u.outputTokens??u.output??0;usage.cacheReadTokens+=u.cacheReadTokens??u.cacheRead??0;}if(e.type==='tool/call')tools.push(e.data?.name);}
 return {requests,tools,usage};
}
