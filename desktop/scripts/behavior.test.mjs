import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from 'three';
import {Companion,chooseClip,isTap,tapRegion} from '../behavior.mjs';
import {Posture,plantFoot} from '../pose-layer.mjs';
import {BehaviorRig} from '../companion.mjs';
import {Crossfade,UpperGesture} from '../motion-blend.mjs';
import {validateSettings} from '../control-server.mjs';

const settings={mode:'normal',natural:true};
function advance(brain,seconds,params={}){
 let event;
 for(let i=0;i<Math.round(seconds*10);i++)event=brain.step(.1,{...settings,...params});
 return event.state;
}
test('typing, waiting, stream, playback and recovery are exclusive',()=>{
 const b=new Companion();
 assert.equal(advance(b,.1,{near:true}),'attention');
 assert.equal(advance(b,.1,{typing:true}),'listening');
 assert.equal(advance(b,.1,{busy:true,typing:true}),'thinking');
 assert.equal(advance(b,.1,{busy:true,streaming:true}),'answering');
 assert.equal(advance(b,.1,{speaking:true,busy:true}),'speaking');
 assert.equal(advance(b,.1),'settling');
 assert.equal(advance(b,3),'idle');
});
test('opt-in autonomous activity observes rest, quiet profiles and cooldown',()=>{
 for(const params of [{},{mode:'active',gaming:true},{mode:'active'}]){
  const b=new Companion(()=>0),times=[];
  for(let i=0;i<3000;i++){
   const e=b.step(.1,{...settings,...params});
   if(e.zone==='auto')times.push(b.time);
  }
  assert.equal(b.state,'rest');
  if(params.mode==='active'&&!params.gaming){
   assert.ok(times.length>=2);assert.ok(times.every((t,i)=>!i||t-times[i-1]>22));
  }else assert.deepEqual(times,[]);
  assert.equal(advance(b,.1,{input:true}),'gesture');
 }
});
test('manual, pause and photography preempt gestures, no queued replay',()=>{
 for(const lock of ['manual','paused','photo']){
  const b=new Companion();assert.ok(b.touch('hand'));
  assert.equal(advance(b,.1),'gesture');
  assert.equal(advance(b,2,{[lock]:true,busy:true}),lock);
  assert.equal(advance(b,.1),'idle');
 }
 const b=new Companion();assert.equal(advance(b,200,{mode:'off'}),'off');
});
test('tap regions, cross-zone throttle, drag exclusion and clip repeat suppression',()=>{
 const from={id:1,x:10,y:10,t:0};
 assert.ok(isTap(from,{...from,t:250}));
 for(const to of [{id:2},{t:700},{x:19}])assert.ok(!isTap(from,{...from,...to}));
 assert.ok(!isTap({...from,drag:true},from));
 assert.deepEqual(['Bip001Head','Bip001LForearm','Bip001Spine',''].map(tapRegion),['head','hand','body',null]);
 const b=new Companion();assert.ok(b.touch('head'));assert.ok(!b.touch('body'));
 advance(b,1);assert.ok(!b.touch('head'));assert.ok(b.touch('hand'));
 const clips=['BoardAct0201','BoardAct0202','Walk'].map(name=>({name,duration:2}));
 assert.equal(chooseClip(clips,'greet',0),1);
 assert.equal(chooseClip(clips.slice(2),'greet',0),-1);
});
test('interrupting a fade conserves total clip weight even with repeated selection',()=>{
 const mesh=new T.Object3D(),mixer=new T.AnimationMixer(mesh),blend=new Crossfade(mixer);
 const clips=[1,2,3].map(x=>new T.AnimationClip(String(x),1,[new T.NumberKeyframeTrack('.position[x]',[0,1],[x,x])]));
 for(let i=0;i<60;i++){
  blend.select(mixer.clipAction(clips[i%3]));blend.step(.06);mixer.update(.06);
  const w=[...blend.actions.keys()].reduce((v,a)=>v+a.getEffectiveWeight(),0);
  assert.ok(Math.abs(w-1)<1e-6);
 }
 blend.settle();mixer.update(.01);assert.equal(blend.actions.size,1);assert.equal(mixer.stats.actions.inUse,1);
 assert.equal(mesh.position.x,3);
});
test('additive gesture mask excludes hips and leaves no residual rotation',()=>{
 const [arm,hip]=['Bip001LUpperArm','Bip001Pelvis'].map(name=>Object.assign(new T.Bone(),{name}));
 const g=new UpperGesture([arm,hip]);
 const tracks=[arm,hip].map(n=>new T.QuaternionKeyframeTrack(n.uuid+'.quaternion',[0,1],[0,0,0,1,1,0,0,0]));
 assert.ok(g.add({duration:1,tracks}));g.step(.45);
 assert.equal(hip.quaternion.w,1);
 const angle=arm.quaternion.angleTo(hip.quaternion);assert.ok(angle>0&&angle<=.46001);
 g.restore();assert.ok(arm.quaternion.equals(hip.quaternion));
 g.end();g.step(.31);assert.equal(g.layers.length,0);
});
test('two-link IK preserves ankle direction, length and stability beyond reach',()=>{
 const [thigh,knee,foot]=[0,1,2].map(()=>new T.Bone());
 new T.Group().add(thigh);thigh.add(knee);knee.add(foot);
 knee.position.set(0,-.5,.04);foot.position.set(0,-.5,-.04);
 const goal=new T.Vector3(.03,-.98,0),q=new T.Quaternion();
 plantFoot({thigh,knee,foot},goal,q);
 assert.ok(foot.getWorldPosition(new T.Vector3()).distanceTo(goal)<1e-6);
 assert.ok(foot.getWorldQuaternion(new T.Quaternion()).angleTo(q)<1e-6);
 plantFoot({thigh,knee,foot},new T.Vector3(0,-2,0),q);
 assert.ok(foot.getWorldPosition(new T.Vector3()).length()<1.01);
});
test('missing rig support degrades safely, including no head and no feet',()=>{
 const rig=new Posture([]);assert.ok(!rig.supported);
 rig.step(.1,{natural:true,ik:true,state:'idle'});rig.restore();
 assert.equal(rig.applied,false);
});
test('stale asynchronous gesture cannot arrive after a skin change',async t=>{
 const rig=new BehaviorRig([],[{name:'BoardAct0201',file:'test',duration:2}],'./');
 let resolve;
 t.mock.method(globalThis,'fetch',()=>new Promise(done=>resolve=done));
 const pending=rig.gesture('hand');rig.stop();
 resolve({ok:true,json:async()=>({tracks:[]})});await pending;
 assert.equal(rig.cache.size,0);assert.equal(rig.upper.layers.length,0);
});
test('workbench rejects forged mode and malformed switches',()=>{
 for(const behaviorMode of ['normal','active','off'])assert.equal(validateSettings({behaviorMode}).behaviorMode,behaviorMode);
 assert.throws(()=>validateSettings({behaviorMode:'invalid'}));
 for(const key of ['tapFeedback','gestures','footLock']){
  assert.equal(validateSettings({[key]:false})[key],false);
  assert.throws(()=>validateSettings({[key]:1}));
 }
});
