import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {normalize,resourcePath} from '../../core/environment.mjs';
import {inspect} from '../../services/health.mjs';
import {historyStore} from '../../services/history.mjs';
import {ownerId} from '../../harness/policy.mjs';
import {VoiceEndpoint} from '../voice-endpoint.mjs';
import {RenderBudget} from '../budget.mjs';

function temporary(t){
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'iris-phase6-'));
 t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}));return tmp;
}
test('portable options migrate schema, drop paths, credentials and unknown fields',()=>{
 const dir=os.tmpdir(),input={version:1,paths:{python:dir},api_key:'fake',adaptive:false,pgr:true,harness:false};
 assert.equal(normalize(input).python,dir);
 assert.deepEqual(normalize(input,{portable:true}),{version:2,adaptive:false,pgr:true,harness:false});
 for(const data of [{version:99},{python:'relative'},{adaptive:'no'},null])assert.throws(()=>normalize(data));
});
test('resource handler confines reads to approved local asset types',t=>{
 const dir=temporary(t);
 fs.writeFileSync(path.join(dir,'x.glb'),'data');
 fs.writeFileSync(path.join(dir,'x.mjs'),'data');
 assert.ok(resourcePath(dir,'x.glb'));
 for(const s of ['../x.glb','x.mjs','/etc/config','..\\foo.json','unknown.glb'])assert.equal(resourcePath(dir,s),null);
});
test('diagnostic output does not include user paths or voice error text',t=>{
 const dir=temporary(t);
 const rows=inspect({base:dir,paths:{assets:dir,python:dir,gpt:dir},cfg:normalize({}),voice:{error:'端口占用 confidential'}});
 assert.ok(rows.some(r=>r.note.includes('端口')));
 assert.ok(!JSON.stringify(rows).includes('confidential'));
 assert.ok(!JSON.stringify(rows).includes('iris-phase6-'));
});
test('DSH recovery protects current history and rejects traversal and corrupt data',t=>{
 const root=temporary(t),store=historyStore(root);
 const dir=path.join(root,'iris-harness',ownerId({sessionKey:'agent:main:iris-desktop'}));
 fs.mkdirSync(dir,{recursive:true});const file=path.join(dir,'chat.json');
 fs.writeFileSync(file,'[]');
 const first=store.backup();
 fs.writeFileSync(file,JSON.stringify([{role:'user',content:[{type:'text',text:'test'}]}]));
 store.restore(first);assert.equal(fs.readFileSync(file,'utf8'),'[]');assert.equal(store.list().length,2);
 assert.throws(()=>store.restore('../chat.json'));
 fs.writeFileSync(file,'{"invalid":true}');
 assert.throws(()=>store.backup());
});
test('budget protects voice load and requires stable samples before recovery',()=>{
 const b=new RenderBudget(),s={adaptive:true,profile:'companion',free:4500,target:30,measured:30,interacting:true};
 assert.equal(b.update(s).fps,60);
 assert.equal(b.update({...s,preparing:true}).cap,1);
 for(let i=0;i<6;i++)assert.equal(b.update(s).cap,1);
 assert.equal(b.update(s).cap,1.25);
 assert.equal(b.update({...s,photo:true,free:400}).cap,Infinity);
 assert.equal(b.update({...s,free:400}).fps,20);
 assert.equal(b.update({...s,adaptive:false}).cap,Infinity);
 for(let i=0;i<3;i++)b.update({...s,measured:12});
 assert.equal(b.level,1);
});
test('only health probes retry on a transient connection reset',async()=>{
 let calls=0;
 const voice={port:9881,voice:'test',model:'sample'};
 const client=new VoiceEndpoint({request:async()=>{
  if(!calls++)throw new TypeError('reset',{cause:{code:'ECONNRESET'}});
  return Response.json({...voice,service:'iris-voice'});
 }});
 assert.equal((await client.probe(voice)).service,'iris-voice');assert.equal(calls,2);
});
