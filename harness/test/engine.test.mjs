import {test} from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {DshEngine} from '../engine.mjs';
test('运行进程失联后清理连接，不重放原请求，下次可重新连接',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'iris-dsh-failure-'));const engine=new DshEngine({identity:{sessionKey:'test'},stateDir:dir});let runs=0,closed=0;
 engine.connect=async()=>{engine.ready=true;engine.harness={run:async()=>{runs++;throw Error('transport lost');},close:async()=>{closed++;}};};
 try{await assert.rejects(engine.run('你好'),/transport lost/);assert.equal(runs,1);assert.equal(closed,1);assert.equal(engine.ready,false);assert.equal(engine.active,null);assert.equal(engine.harness,null);await engine.connect();assert.equal(engine.ready,true);}finally{await engine.close();fs.rmSync(dir,{recursive:true});}
});
