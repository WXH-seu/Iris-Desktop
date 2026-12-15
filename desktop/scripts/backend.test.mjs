import {test} from 'node:test';
import assert from 'node:assert/strict';
import {IrisBackend} from '../backend.mjs';

test('离线聊天立即报错，在线请求携带明确执行期限和独立请求编号',async()=>{
 const backend=new IrisBackend();
 await assert.rejects(backend.send('你好'),/尚未连接/);
 const calls=[];backend.connected=true;backend.client={request:async(name,args)=>{calls.push({name,args});return {runId:'test'};}};
 await backend.send('你好');await backend.send('你好');
 assert.equal(calls[0].name,'chat.send');assert.equal(calls[0].args.timeoutMs,90000);
 assert.equal(calls[0].args.sessionKey,'agent:main:iris-desktop');
 assert.notEqual(calls[0].args.idempotencyKey,calls[1].args.idempotencyKey);
});
test('新版忙碌时拒绝第二条，停止后能继续且不会自动重放',async()=>{
 const events=[],calls=[];const backend=new IrisBackend(e=>events.push(e),{engine:'dsh'});backend.connected=true;
 backend.dsh={run:(message,{signal})=>{calls.push(message);return new Promise((resolve,reject)=>{signal.addEventListener('abort',()=>reject(Error('cancelled')),{once:true});if(message==='继续')resolve({text:'我在',metrics:{seconds:1}});});},close:async()=>{}};
 const first=await backend.send('长请求');assert.ok(first.runId);await assert.rejects(backend.send('重复请求'),/仍在处理/);await backend.abort();
 assert.equal(events.filter(e=>e.event==='chat'&&e.payload.state==='aborted').length,1);
 await backend.send('继续');await new Promise(r=>setTimeout(r,0));assert.deepEqual(calls,['长请求','继续']);assert.equal(events.at(-1).payload.state,'final');assert.equal(backend.run,null);
});
test('聊天方式无效或任务进行中时，切换不会启动另一个循环',async()=>{
 const backend=new IrisBackend();await assert.rejects(backend.switchEngine('other'),/无效/);backend.run={runId:'active'};await assert.rejects(backend.switchEngine('dsh'),/停止/);assert.equal(backend.engine,'openclaw');
});
test('切换后旧连接的延迟完成不会覆盖当前状态',async()=>{
 const events=[];let ready;const backend=new IrisBackend(e=>events.push(e),{engine:'dsh'});backend.dsh={connect:()=>new Promise(r=>ready=r)};const pending=backend.connect();backend.connectionId++;backend.engine='openclaw';backend.connected=true;ready();assert.equal(await pending,false);assert.equal(backend.connected,true);assert.equal(events.length,0);
});
