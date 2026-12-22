import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {persona,refreshRole,isBootstrapRole} from '../persona.mjs';
import {apply} from '../iris-plugin.mjs';

function files(t,dispose){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'iris-role-test-'));
 t.after(()=>{dispose?.();fs.rmSync(dir,{recursive:true,force:true});});
 const put=(file,content)=>fs.writeFileSync(path.join(dir,file),content);
 put('SOUL.md','原有语言风格 {{literal}}');put('IDENTITY.md','原有身份');
 put('USER.md','仅个人资料');put('CHARACTER_CANON.md','角色背景');
 return {dir,put,engine:{workspace:dir,identity:{messageChannel:'webchat',sessionKey:'agent:main:iris-desktop'},
   desktopExpression:{instruction:'表情指令'},personaPath:path.join(dir,'persona.md')}};
}
test('桌宠保留原始角色段落和表情，QQ 不带个人文件和表情',t=>{
 const {dir,engine}=files(t);
 const desktop=persona(dir,'webchat',engine.desktopExpression);
 const qq=persona(dir,'qqbot',engine.desktopExpression);
 assert.ok(qq.endsWith('\n\n--- SOUL.md ---\n原有语言风格 {{literal}}\n\n--- IDENTITY.md ---\n原有身份\n\n--- CHARACTER_CANON.md ---\n角色背景'));
 assert.equal(desktop,qq+'\n\n--- USER.md ---\n仅个人资料\n表情指令');
 assert.doesNotMatch(qq,/仅个人资料|表情指令/);
});
test('重新初始化的模板不能覆盖上次的角色副本',t=>{
 const {dir,engine,put}=files(t);
 assert.equal(refreshRole(engine,fs.writeFileSync),true);
 assert.equal(refreshRole(engine,fs.writeFileSync),false);
 const saved=fs.readFileSync(engine.personaPath,'utf8');
 put('SOUL.md','# SOUL.md - Who You Are\n## Core Truths');
 put('IDENTITY.md','# IDENTITY.md - Who Am I?\nFill this in');
 assert.equal(isBootstrapRole(dir),false);
 fs.unlinkSync(path.join(dir,'CHARACTER_CANON.md'));
 assert.equal(isBootstrapRole(dir),true);
 assert.throws(()=>refreshRole(engine,fs.writeFileSync),/初始模板/);
 assert.equal(fs.readFileSync(engine.personaPath,'utf8'),saved);
});
test('恢复会话及修改角色后更新主系统消息，普通后续步骤复用原会话',async t=>{
 const prior=process.env.IRIS_HARNESS_CONTEXT;
 const effects=[],hooks={};let section;
 const {dir,engine,put}=files(t,()=>{
  for(const dispose of effects)dispose?.();
  if(prior===undefined)delete process.env.IRIS_HARNESS_CONTEXT;else process.env.IRIS_HARNESS_CONTEXT=prior;
 });
 const request=path.join(dir,'request.json');
 refreshRole(engine,fs.writeFileSync);
 fs.writeFileSync(request,JSON.stringify({...engine,requestId:'test',task:'chat',databasePath:path.join(dir,'test.sqlite')}));
 process.env.IRIS_HARNESS_CONTEXT=request;
 apply({tools:{register(){}},systemPrompt:{section:value=>section=value},effect:fn=>effects.push(fn()),on:(name,fn)=>hooks[name]=fn});
 const step=()=>hooks['agent/pre-step']({},async()=>({kind:'enter',messages:['keep']}));
 assert.equal(section.interpolate,false);assert.equal(section.complete,true);
 assert.match(section.text(),/原有语言风格/);
 assert.deepEqual(await step(),{kind:'enter',messages:['keep'],startsRequestSeries:true});
 section.text();assert.equal((await step()).startsRequestSeries,undefined);
 put('SOUL.md','新语气');refreshRole(engine,fs.writeFileSync);
 assert.match(section.text(),/新语气/);
 assert.equal((await step()).startsRequestSeries,true);
});
