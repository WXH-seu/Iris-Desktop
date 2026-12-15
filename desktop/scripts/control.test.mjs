import {test} from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import {createControlServer,validateSettings} from '../control-server.mjs';
test('控制入口拒绝无密钥、网页跨域、过长请求；退出清理发现文件',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'iris-control-'));const server=await createControlServer({directory:dir,getState:()=>({ready:true}),execute:(a,v)=>{if(a!=='settings')throw Error('未知操作');return validateSettings(v);}});
 const info=JSON.parse(fs.readFileSync(path.join(dir,'control.json'))),url=`http://127.0.0.1:${info.port}`;
 const headers={Authorization:`Bearer ${info.token}`,'Content-Type':'application/json'};
 try{
  assert.equal((await fetch(url+'/state')).status,403);
  assert.equal((await fetch(url+'/state',{headers:{...headers,Origin:'https://example.com'}})).status,403);
  assert.equal((await (await fetch(url+'/state',{headers})).json()).ready,true);
  assert.equal((await fetch(url+'/action',{method:'POST',headers,body:JSON.stringify({action:'settings',value:{fps:24,paused:true}})})).status,200);
  assert.equal((await fetch(url+'/action',{method:'POST',headers,body:JSON.stringify({action:'settings',value:{fps:999}})})).status,400);
  assert.equal((await fetch(url+'/action',{method:'POST',headers,body:JSON.stringify({action:'arbitrary-rpc'})})).status,400);
  assert.equal((await fetch(url+'/action',{method:'POST',headers,body:'x'.repeat(40001)})).status,413);
 }finally{server.close();assert.equal(fs.existsSync(path.join(dir,'control.json')),false);fs.rmdirSync(dir);}
});
test('设置仅允许有界数值和明确开关',()=>{assert.throws(()=>validateSettings({voice:'false'}));assert.throws(()=>validateSettings({scale:NaN}));assert.throws(()=>validateSettings({token:'x'}));assert.deepEqual(validateSettings({scale:100,volume:.5,voice:false}),{scale:100,volume:.5,voice:false});});
