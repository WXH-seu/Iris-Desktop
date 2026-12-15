import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {roleFiles,call,root} from '../workbench/services.mjs';

test('角色文件只允许四个角色文档，保存前备份，外部修改后拒绝覆盖',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'iris-roles-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const op=roleFiles(dir,dir);
 const name='IDENTITY.md',p=path.join(dir,name);
 fs.writeFileSync(p,'original');
 assert.throws(()=>op('role',{name:'../IDENTITY.md'}));
 const initial=op('role',{name});
 const result=op('save',{name,version:initial.version,text:'updated'});
 assert.equal(result.backups.length,1);
 assert.equal(op('preview',{name,backup:result.backups[0]}).text,'original');
 assert.equal(fs.readFileSync(p,'utf8'),'updated');
 assert.throws(()=>op('preview',{name,backup:'../other'}));
 fs.writeFileSync(p,'external');
 assert.throws(()=>op('save',{name,version:result.version,text:'lost'}),/其他位置/);
 assert.equal(fs.readFileSync(p,'utf8'),'external');
});
test('背景文件缺失时可先起草，只有显式保存才创建文件',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'iris-background-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const op=roleFiles(dir,dir),name='CHARACTER_CANON.md';
 assert.equal(op('role',{name}).exists,false);
 assert.ok(!fs.existsSync(path.join(dir,name)));
 op('save',{name,version:'absent',text:'content'});
 assert.equal(op('role',{name}).text,'content');
 assert.throws(()=>op('save',{name,version:'absent',text:'stale'}));
});
test('工作台拒绝未知动作和越界设置，不触发实际控制',async()=>{
 await assert.rejects(call('invalid'));
 await assert.rejects(call('gateway','arbitrary'));
 await assert.rejects(call('pet',{key:'arbitrary'}));
 await assert.rejects(call('pet',{key:'settings',value:{scale:200}}));
 await assert.rejects(call('startup',{key:'arbitrary',enabled:true}));
 await assert.rejects(call('policy','invalid'));
});
test('所有本地涂装均有非空的 WebP 预览',{skip:!fs.existsSync(path.join(root,'assets/catalog.json'))},()=>{
 const skins=JSON.parse(fs.readFileSync(path.join(root,'assets/catalog.json'),'utf8'));
 for(const {id,files} of skins){
  if(!files.some(f=>f.file==='base.glb'))continue;
  const image=fs.readFileSync(path.join(root,'art',id+'.webp'));
  assert.equal(image.toString('ascii',8,12),'WEBP');assert.ok(image.length>1000);
 }
});
