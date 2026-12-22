import {QuaternionKeyframeTrack,Raycaster,Vector2,Vector3} from 'three';
import {unpack} from './animation.mjs';
import {Companion,chooseClip,tapRegion,isTap,states} from './behavior.mjs';
import {UpperGesture} from './motion-blend.mjs';
import {Posture} from './pose-layer.mjs';

const ray=new Raycaster(),center=new Vector3();
export function pick(model,camera,point,diagnostics){
 model.updateMatrixWorld(true);
 camera.updateMatrixWorld();
 ray.setFromCamera(point,camera);
 const meshes=[];
 model.traverseVisible(o=>{
  if(!o.isMesh||o.userData.irisEffect)return;
  if(o.isSkinnedMesh)o.computeBoundingSphere();
  meshes.push(o);
 });
 const hit=ray.intersectObjects(meshes,false)[0];
 if(!hit)return null;
 const {object,face}=hit,attrs=object.geometry.attributes;
 if(face&&attrs.skinWeight&&object.skeleton){
  let best=0,bone;
  for(const index of [face.a,face.b,face.c]){
   for(let k=0;k<4;k++){
    const w=attrs.skinWeight.getComponent(index,k);
    if(w>best){
     best=w;bone=object.skeleton.bones[attrs.skinIndex.getComponent(index,k)];
    }
   }
  }
  // Accessories can have custom bone names. Trace their attachment point.
  for(let b=bone;b;b=b.parent){
   if(diagnostics)diagnostics.push(b.name);
   const region=tapRegion(b.name);
   if(region==='head'||region==='hand')return region;
   if(/^Bip001(?:Spine\d*|Pelvis|[LR]Thigh)$/.test(b.name))break;
  }
 }
 return tapRegion(object.name||'body');
}
export function listenForTaps(canvas,camera,getModel,callback){
 let start=null;
 const event=e=>({id:e.pointerId,x:e.clientX,y:e.clientY,t:e.timeStamp});
 canvas.addEventListener('pointerdown',e=>{start=e.isPrimary&&e.button===0?event(e):null;});
 canvas.addEventListener('pointermove',e=>{
  if(start&&Math.hypot(e.clientX-start.x,e.clientY-start.y)>5)start.drag=true;
 });
 canvas.addEventListener('pointercancel',()=>{start=null;});
 canvas.addEventListener('pointerup',e=>{
  const ok=isTap(start,event(e));start=null;
  if(!ok)return;
  const model=getModel();if(!model)return;
  const r=canvas.getBoundingClientRect();
  const zone=pick(model,camera,new Vector2(2*(e.clientX-r.left)/r.width-1,1-2*(e.clientY-r.top)/r.height));
  if(zone)callback(zone);
 });
}

export class BehaviorRig{
 constructor(nodes,clips,base){
  this.nodes=nodes;this.clips=clips;this.base=base;
  this.brain=new Companion();this.posture=new Posture(nodes);this.upper=new UpperGesture(nodes);
  this.cache=new Map();this.previous=-1;this.lastLayer=-100;this.drag=new Vector2();
 }
 get label(){return states[this.brain.state];}
 restore(){this.posture.restore();this.upper.restore();}
 stop(){
  this.pending?.abort();this.pending=null;this.brain.cancel();this.brain.state="idle";this.brain.input();this.lastLayer=-100;
  this.posture.reset();this.upper.clear();this.drag.set(0,0);
 }
 async gesture(kind){
  const now=this.brain.time;
  if(now-this.lastLayer<1.6&&!['hand','body','head','greet'].includes(kind))return;
  const index=chooseClip(this.clips,kind,this.previous);
  if(index<0)return;
  this.lastLayer=now;
  this.pending?.abort();
  const controller=this.pending=new AbortController();
  const desc=this.clips[index];
  try{
   let clip=this.cache.get(index);
   if(!clip){
    const response=await fetch(this.base+desc.file,{signal:controller.signal});
    if(!response.ok)throw Error('动作不可用');
    const data=await response.json(),tracks=[];
    if(controller.signal.aborted)return;
    for(const tr of data.tracks){
     if(tr.property!=='quaternion')continue;
     const name=this.nodes[tr.node]?.uuid+'.quaternion';
     if(!this.upper.mask.has(name))continue;
     const {times,values}=unpack(tr,data.packing);
     tracks.push(new QuaternionKeyframeTrack(name,times,values));
    }
    clip={tracks,duration:desc.duration};
    this.cache.set(index,clip);
    if(this.cache.size>4)this.cache.delete(this.cache.keys().next().value);
   }
   if(!controller.signal.aborted&&this.brain.time-now<1.8&&this.upper.add(clip,kind==='auto'?.22:kind==='thinking'?.24:.43))this.previous=index;
  }catch(e){if(!controller.signal.aborted)console.warn('互动动作未能加载，保留待机',e.message);}
  finally{if(this.pending===controller)this.pending=null;}
 }
 step(dt,signals,{prefs,camera,pointer,expression}){
  const tracking=prefs.followPointer&&pointer.age<2.8&&Math.abs(pointer.x)<=1.05&&Math.abs(pointer.y)<=1.05;
  const result=this.brain.step(dt,{...signals,mode:prefs.behaviorMode,natural:prefs.naturalIdle,
   near:tracking,gaming:prefs.profile==='gaming'||prefs.profile==='focus'});
  dt=Math.min(.24,dt);
  if(result.changed){
   this.pending?.abort();this.upper.end();
   if(result.mood&&prefs.emotions)expression?.express('',{mood:result.mood,intensity:result.zone==='auto'?.32:.75,seconds:2.5});
   if(result.gesture&&prefs.gestures)this.gesture(result.gesture);
  }
  if(['manual','off','photo','paused'].includes(result.state))return;
  this.upper.step(dt);
  let gaze;
  if(tracking&&this.posture.head&&!expression){
   camera.updateMatrixWorld();
   this.posture.head.getWorldPosition(center).project(camera);
   gaze={x:pointer.x-center.x,y:pointer.y-center.y};
  }
  this.posture.step(dt,{state:result.state,speechLean:signals.speechLean,natural:prefs.naturalIdle,ik:prefs.footLock,
   gaze,camera:expression?null:camera});
  this.drag.multiplyScalar(Math.exp(-dt*6));
 }
}
