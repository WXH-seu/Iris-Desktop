import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as T from 'three';
import {unpack} from '../animation.mjs';
import {SecondaryMotion,pushOut} from '../secondary-motion.mjs';
import {lightAt} from '../studio-light.mjs';
import {validateSettings} from '../control-server.mjs';

test('daylight transitions and studio preferences',()=>{
 for(const [h,name] of [[0,'moon'],[6,'sunset'],[8,'daylight'],[16,'daylight'],[17,'sunset'],[20,'moon']])
  assert.equal(lightAt('auto',h),name);
 assert.equal(lightAt('daylight',1),'daylight');
 for(const lighting of ['classic','daylight','sunset','moon','auto'])for(const dynamics of ['natural','gentle','off'])
  assert.deepEqual(validateSettings({lighting,dynamics}),{lighting,dynamics});
 assert.throws(()=>validateSettings({lighting:'invalid'}));
 assert.throws(()=>validateSettings({dynamics:1}));
});
test('capsules handle centreline, endpoints, spheres, limits and non-contact',()=>{
 const a=new T.Vector3(),b=new T.Vector3(0,1,0),p=new T.Vector3(.2,.3,0);
 assert(!pushOut(p,a,b,.1,1));
 p.set(.03,.5,0);assert(pushOut(p,a,b,.1,.02));assert(Math.abs(p.x-.05)<1e-6);
 p.set(0,1.01,0);assert(pushOut(p,a,b,.1,.2));assert.equal(p.y,1.1);
 p.set(0,.2,0);assert(pushOut(p,a,b,.1,.5));assert.equal(p.x,.1);
 p.copy(a);assert(pushOut(p,a,a,.04,.2));assert.equal(p.length(),.04);
});

for(const tag of ['9271','9371']){
 const root=new URL('../assets/r5sailinnamd01'+tag+'/',import.meta.url);
 const read=file=>fs.readFileSync(new URL(file,root));
 const json=file=>JSON.parse(read(file));
 test(tag+' motion stability across the local catalogue',{skip:!fs.existsSync(new URL('iris-hd.glb',root))},()=>{
  const buf=read('iris-hd.glb');
  const g=JSON.parse(buf.toString('utf8',20,20+buf.readUInt32LE(12)));
  const nodes=g.nodes.map(n=>{const o=new T.Object3D();o.name=n.name;return o;});
  const model=new T.Group();
  for(const i of g.scenes[0].nodes)model.add(nodes[i]);
  g.nodes.forEach((n,i)=>{
   for(const j of n.children??[])nodes[i].add(nodes[j]);
   if(n.skin!=null)nodes[i].skeleton={bones:g.skins[n.skin].joints.map(j=>nodes[j])};
  });
  const reset=()=>g.nodes.forEach((n,i)=>{
   const o=nodes[i];o.position.fromArray(n.translation??[0,0,0]);
   o.quaternion.fromArray(n.rotation??[0,0,0,1]);o.scale.fromArray(n.scale??[1,1,1]);
  });
  reset();
  const rig=new SecondaryMotion(model,nodes);
  assert(rig.links.length>150&&rig.adjacent.length>0);
  let frames=0,peak=0;
  const clips=json('manifest.json').clips;
  for(const clip of clips){
   rig.reset();reset();
   const data=json(clip.file);
   const tracks=data.tracks.filter(t=>t.property!=='weights').map(track=>{
    const {values,times}=unpack(track,data.packing);
    return {object:nodes[track.node][track.property],times,values,stride:track.property==='quaternion'?4:3};
   });
   for(const f of [0,.12,.26,.5,.74,.88,1]){
    rig.restore();
    for(const tr of tracks){
     const index=Math.round((tr.times.length-1)*f);
     tr.object.fromArray(tr.values,index*tr.stride);
    }
    const time=[1/60,1/30,1/12,.15,.24][frames%5];
    rig.step(time,1,/Stand|Idle/.test(clip.name));
    for(const l of rig.links){
     assert(Number.isFinite(l.particle.lengthSq())&&Number.isFinite(l.bone.matrixWorld.determinant()),clip.name);
     const dot=Math.abs(l.bone.quaternion.dot(l.base))/(l.bone.quaternion.length()*l.base.length());
     const angle=2*Math.acos(Math.min(1,dot));
     assert(angle<=l.angle+1e-5,clip.name+' '+l.bone.name+' '+angle);
     peak=Math.max(peak,angle);
    }
    rig.restore();
    assert(rig.links.every(l=>l.base.equals(l.bone.quaternion)));
    frames++;
   }
  }
  assert(peak>.01&&rig.metrics.contacts>0);
  rig.reset();reset();
  for(let j=0;j<720;j++)rig.step(1/30,1,true);
  assert(rig.links.every(l=>l.particle.distanceTo(l.target)<=l.length*l.angle*1.01+.001));
  const original=rig.spines.map(s=>s.base.clone());
  rig.step(1);
  assert(!rig.applied&&rig.spines.every((s,i)=>s.bone.quaternion.equals(original[i])));
  console.log({tag,clips:clips.length,frames,peak,links:rig.links.length,contacts:rig.metrics.contacts});
 });
}
