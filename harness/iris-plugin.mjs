import fs from 'node:fs';
import {createTools,Store,HuaxuClient} from '../pgr-plugin/lib.mjs';
import {PGR_TOOLS,ownerIdentity,TurnBudget,mayWrite} from './policy.mjs';
export const name='iris-companion';
export const inject=['tools','systemPrompt','agents'];
export function apply(ctx){
 const requestPath=process.env.IRIS_HARNESS_CONTEXT;
 if(!requestPath)throw Error('Iris runtime context is required');
 const current=()=>{const r=JSON.parse(fs.readFileSync(requestPath,'utf8'));ownerIdentity(r.identity);if(!r.requestId)throw Error('缺少请求身份');return r;};
 const initial=current();const store=new Store(initial.databasePath),client=new HuaxuClient(store),budget=new TurnBudget();
 ctx.effect(()=>()=>store.close());
 let previousRole,assembledRole;
 ctx.systemPrompt.section({name:'iris-persona',order:0,complete:true,interpolate:false,text:()=>{
  assembledRole=fs.readFileSync(initial.personaPath,'utf8');
  return assembledRole;
 }});
 // Keep one immediate baseline tool: the provider rejects an all-deferred
 // declaration when game tools are first added after a chat-only turn.
 ctx.tools.register({name:'iris_capabilities',description:'仅在用户询问当前功能时查看本机 Iris 可用能力，普通聊天无需调用。',parameters:{type:'object',properties:{},additionalProperties:false},output:{schema:{type:'object',additionalProperties:true},render:(_args,value)=>[{type:'text',text:JSON.stringify(value)}]},execute:async()=>({chat:true,pgr:true,fixedCommand:'/pgr',otherFunctions:'可切换原有完整功能'})});
 ctx.on('system-prompt/assemble',async(_assembly,_context,next)=>{const a=await next(),r=current();return {...a,tools:a.tools.filter(t=>t.name==='iris_capabilities'||r.task==='game'&&PGR_TOOLS.includes(t.name))};});
 ctx.on('agent/pre-step',async(_payload,next)=>{
  const r=current();budget.begin(r.requestId);
  if(!budget.step())return {kind:'reject'};
  const step=await next();
  // A resumed session can carry a second, stale system message in history.
  // Normalize the head once on resume and after edits, keeping all chat turns.
  if(step.kind==='enter'&&assembledRole!==previousRole){
   previousRole=assembledRole;
   return {...step,startsRequestSeries:true};
  }
  return step;
 });
 ctx.on('agent/request',async(_payload,next)=>{const config=await next(),r=current();return {...config,reasoningEffort:r.task==='chat'?'off':'low',maxTokens:2048};});
 // Identity and budgets come from the host-owned context, never model arguments.
 for(const tool of createTools(()=>client,initial.identity))ctx.tools.register({
  name:tool.name,description:tool.description,parameters:tool.parameters,
  output:{schema:{type:'object',additionalProperties:true},render:(_args,value)=>[{type:'text',text:JSON.stringify(value)}]},
  async execute(args,exec){
   const r=current();budget.begin(r.requestId);
   if(r.task!=='game')throw Error('当前任务未开放游戏工具，请直接回答用户');
   if(!mayWrite(tool.name,args,r.writes))throw Error('WRITE_NOT_REQUESTED：用户本轮未明确要求这项绑定或保存操作，请先询问。');
   const denied=budget.admit(tool.name,args);if(denied)throw Error(`${denied}：请使用已有结果回复，不再重试查询。`);
   const scoped=createTools(()=>client,ownerIdentity(r.identity)).find(t=>t.name===tool.name);
   const result=await scoped.execute(exec.callId,args,exec.signal);
   const value=JSON.parse(result.content[0].text);
   if(result.isError)throw Error(`${value.code}: ${value.message}\n${JSON.stringify(value)}`);
   return value;
  },
 });
}
