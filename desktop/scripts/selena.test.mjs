import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {validateSettings} from '../control-server.mjs';
import {loadVariant,hasVariant} from '../selena.mjs';

test('HD flag is boolean, limited to two skins, with a material-only fallback',async t=>{
 const warn=t.mock.method(console,'warn',()=>{});
 assert.throws(()=>validateSettings({selenaHD:'yes'}));
 assert.deepEqual(validateSettings({selenaHD:false}),{selenaHD:false});
 assert.equal(hasVariant('r5sailinnamd010031'),false);
 const loader={loadAsync:async file=>{if(file.endsWith('iris-hd.glb'))throw Error('absent');return file;}};
 const entry={id:'r5sailinnamd019371'};
 const load=quality=>loadVariant(loader,'./',entry,{model:'base.glb'},{quality,selenaHD:true});
 assert.deepEqual(await load('low'),{asset:'./base.glb',mode:'材质增强'});
 assert.deepEqual(await load('high'),{asset:'./base.glb',mode:'材质增强'});
 assert.equal(warn.mock.callCount(),1);
});
for(const id of ['r5sailinnamd019271','r5sailinnamd019371']){
 const path=new URL('../assets/'+id+'/',import.meta.url);
 const read=file=>fs.readFileSync(new URL(file,path));
 const json=file=>JSON.parse(read(file));
 const unpack=b=>JSON.parse(b.toString('utf8',20,20+b.readUInt32LE(12)));
 test(id+'  original rig, expressions, weighted vertices and all clip bindings',{skip:!fs.existsSync(new URL('iris-hd.glb',path))},()=>{
  const src=read('base.glb'),out=read('iris-hd.glb'),g=unpack(out),original=unpack(src);
  const offset=28+out.readUInt32LE(12);
  assert.equal(out.readUInt32LE(8),out.length);
  assert.equal(offset+g.buffers[0].byteLength,out.length);
  const entry=JSON.parse(fs.readFileSync(new URL('../catalog.json',path))).find(e=>e.id===id);
  assert.equal(createHash('sha256').update(src).digest('hex'),entry.files.find(f=>f.file==='base.glb').sha256);
  assert.deepEqual(original.skins,g.skins);
  // JSON serialization normalizes signed zero on bone axes.
  assert.deepEqual(JSON.parse(JSON.stringify(original.nodes.slice(1))),g.nodes.slice(1,original.nodes.length));
  assert.deepEqual(original.nodes[0].children,g.nodes[0].children.slice(0,original.nodes[0].children.length));
  original.meshes.forEach((m,i)=>assert.deepEqual(m.extras?.targetNames,g.meshes[i].extras?.targetNames));
  function data(i){
   const a=g.accessors[i],v=g.bufferViews[a.bufferView],size=Number(a.type.at(-1))||1;
   const T=({5123:Uint16Array,5125:Uint32Array,5126:Float32Array,5121:Uint8Array})[a.componentType];
   return new T(out.buffer,out.byteOffset+offset+(v.byteOffset??0)+(a.byteOffset??0),a.count*size);
  }
  for(const node of g.nodes.filter(n=>n.mesh!=null)){
   for(const p of g.meshes[node.mesh].primitives){
    const a=p.attributes,count=g.accessors[a.POSITION].count;
    for(const i of [...Object.values(a),...(p.targets??[]).flatMap(t=>Object.values(t))])assert.equal(g.accessors[i].count,count);
    for(const i of data(p.indices))assert(i<count);
    const w=data(a.WEIGHTS_0),j=data(a.JOINTS_0),limit=g.skins[node.skin].joints.length;
    for(let k=0;k<w.length;k+=4){
     assert(Math.abs(w[k]+w[k+1]+w[k+2]+w[k+3]-1)<.001,node.name+' weights at '+k/4);
     for(let n=k;n<k+4;n++)assert(j[n]<limit&&w[n]>=0);
    }
   }
  }
  const clips=json('manifest.json').clips;
  for(const c of clips){
   for(const t of json(c.file).tracks){
    const n=g.nodes[t.node];
    assert(n&&t.node<original.nodes.length,c.name);
    if(t.property==='weights')assert((t.target??0)<g.meshes[n.mesh].primitives[0].targets.length,c.name);
   }
  }
  console.log(id,clips.length,'clips checked');
 });
}
