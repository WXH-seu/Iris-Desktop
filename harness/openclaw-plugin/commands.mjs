import {ownerIdentity,ownerId} from '../policy.mjs';
import {RoutingStore,modeLabel} from '../routing.mjs';
import {MemoryPolicyStore} from '../memory-policy.mjs';

export function identityFromContext(ctx){return ownerIdentity({agentId:/^agent:([^:]+):/.exec(ctx.sessionKey??'')?.[1]??'main',messageChannel:ctx.channelId??ctx.channel,agentAccountId:ctx.accountId,requesterSenderId:ctx.senderId,sessionKey:ctx.sessionKey});}
const switchModes=new Map([['新版','dsh'],['原版','openclaw'],['旧版','openclaw'],['默认','default']]);
export function createHarnessCommand({createEngine,routing=new RoutingStore(),memoryStore=new MemoryPolicyStore(),maxOwners=4,idleMs=600000,now=Date.now}={}){
 const pool=new Map();let gate=Promise.resolve(),closed=false;
 const exclusive=fn=>{const task=gate.then(fn);gate=task.catch(()=>{});return task;};
 const evictIdle=async()=>{for(const [key,item]of pool){if(!item.engine.active&&now()-item.used>idleMs){await item.engine.close();pool.delete(key);}}};
 const closeIdle=()=>exclusive(evictIdle);
 async function reply(identity,text){
  const key=ownerId(identity);
  const item=await exclusive(async()=>{
   if(closed)throw Error('新版正在关闭，请稍后重试');
   await evictIdle();const existing=pool.get(key);if(existing){existing.used=now();return existing;}
   if(pool.size>=maxOwners){const oldest=[...pool].filter(([,v])=>!v.engine.active).sort((a,b)=>a[1].used-b[1].used)[0];if(!oldest)throw Error('新版正在处理其他请求，请稍后重试。');await oldest[1].engine.close();pool.delete(oldest[0]);}
   const engine=await createEngine(identity);const created={engine,used:now()};pool.set(key,created);return created;
  });
  item.used=now();try{return await item.engine.run(text);}finally{item.used=now();}
 }
 const command={name:'iris',description:'新版聊天与游戏查询；/iris 切换 新版、原版或默认；/iris 状态。',acceptsArgs:true,requireAuth:true,
  async handler(ctx){
   const done=text=>({text,continueAgent:false});
   if(!ctx.isAuthorizedSender)return done('此指令需要当前渠道授权。');
   const text=(ctx.args??'').trim();
   if(!text||text==='帮助')return done('QQ 普通文字聊天默认使用 Iris 新版。\n/iris 切换 新版：本会话使用新版。\n/iris 切换 原版：本会话使用原有完整功能。\n/iris 切换 默认：跟随本机控制台的 QQ 默认设置。\n/iris 状态：查看模式与运行情况。\n/iris 停止：请求停止本会话的新版回复。\n/iris 你的问题：单次明确使用新版。固定查询继续使用 /pgr。\n切换只影响你在当前会话中的后续消息；两种模式分别保存记录。');
   try{
    const identity=identityFromContext(ctx);const item=pool.get(ownerId(identity));
    const memory=/^记忆\s+(加长|标准|状态)$/.exec(text);
    if(memory){
     if(memory[1]==='状态'){const policy=memoryStore.get(identity);return done(`当前新版会话记忆：${policy.mode==='extended'?'加长':'标准'}。${policy.compaction?'\n压缩阈值比例 90%，压缩后近期原文保留比例 50%。':''}\n新版和原版记录分别保存。`);}
     return done(await exclusive(async()=>{
      const key=ownerId(identity),current=pool.get(key);
      if(current?.engine.active)throw Error('请等待当前回复结束后再设置记忆');
      const policy=memoryStore.set(identity,memory[1]==='加长'?'extended':'normal');
      if(current){await current.engine.close();pool.delete(key);}
      return `已为你在当前 QQ 私聊开启${policy.mode==='extended'?'加长':'标准'}记忆，下次新版回复生效。原有会话继续恢复，不清空记录。${policy.mode==='extended'?'\n较长的上下文可能增加回复耗时和输入用量；不会自动生成跨会话个人档案。':''}`;
     }));
    }
    if(/^记忆(?:\s|$)/.test(text))return done('在 QQ 私聊使用 /iris 记忆 加长、/iris 记忆 标准 或 /iris 记忆 状态。设置和查看均不调用模型。');
    const match=/^切换\s+(新版|原版|旧版|默认)$/.exec(text);
    if(match){const selected=routing.setOwner(identity,switchModes.get(match[1]));return done(`已切换为${modeLabel(selected.mode)}${selected.override?'':'（跟随默认）'}。仅影响你在当前会话中的后续普通文字聊天，其他成员不变。\n两种模式分别保存聊天记录；/pgr 固定查询继续可用。`);}
    if(text.startsWith('切换'))return done('使用 /iris 切换 新版、/iris 切换 原版 或 /iris 切换 默认。');
    if(text==='状态'){
     const selected=routing.selection(identity);
     return done(`当前普通聊天：${modeLabel(selected.mode)}（${selected.override?'本会话个人设置':'跟随默认'}）。\nQQ 默认：${modeLabel(selected.defaultMode)}。\n`+(item?`Iris 新版 · ${item.engine.active?'正在回复':'可继续聊天'}${item.engine.metrics?`\n最近回复 ${item.engine.metrics.seconds.toFixed(1)} 秒，工具查询 ${item.engine.metrics.tools.length} 次。`:''}`:'本会话尚未使用新版。'));
    }
    if(text==='停止'){await item?.engine.cancel();return done('已请求停止本会话的新版回复。');}
    return done((await reply(identity,text)).text);
   }catch(e){return done('新版暂时未完成：'+e.message+'\n可以稍后重试，或发送 /iris 切换 原版；固定查询继续使用 /pgr。');}
  },
 };
 return {command,reply,closeIdle,async close(){closed=true;await exclusive(async()=>{await Promise.allSettled([...pool.values()].map(v=>v.engine.close()));pool.clear();});}};
}
