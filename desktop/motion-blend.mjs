import {Quaternion,MathUtils} from 'three';
const smooth=t=>t*t*(3-2*t);
// Retire actions in mixer time, so pausing and slow playback preserve fades.
export class Crossfade {
 constructor(mixer){this.mixer=mixer;this.actions=new Map();}
 select(action){
  for(const [a,v] of this.actions)v.start=a.getEffectiveWeight();
  if(!this.actions.has(action))this.actions.set(action,{start:0});
  this.target=action;this.elapsed=0;
  action.reset().stopFading().setEffectiveWeight(this.actions.size===1?1:this.actions.get(action).start).play();
  if(this.actions.size===1)this.actions.get(action).start=1;
 }
 step(dt){
  if(!this.target)return;
  this.elapsed+=dt;
  const k=smooth(Math.min(1,this.elapsed/.28));
  for(const [a,v] of this.actions){
   if(a!==this.target&&k===1){
    a.stop();this.mixer.uncacheAction(a.getClip());this.actions.delete(a);
   }else a.setEffectiveWeight(MathUtils.lerp(v.start,a===this.target?1:0,k));
  }
 }
 settle(){
  this.step(1);
 }
}

// Rotation-only additive deltas in local joint space. Exclude hips, fingers,
// head, facial channels and cloth so their respective controllers retain ownership.
export class UpperGesture {
 constructor(nodes){
  this.mask=new Map();
  for(const node of nodes){
   if(!node||!/^Bip001(Spine[12]?|[LR](Clavicle|UpperArm|Forearm|Hand))$/.test(node.name))continue;
   this.mask.set(node.uuid+'.quaternion',node);
  }
  this.layers=[];this.saved=new Map();this.delta=new Quaternion();this.turn=new Quaternion();
 }
 add(clip,strength=.42){
  const tracks=[];
  for(const track of clip.tracks){
   const node=this.mask.get(track.name);
   if(!node||track.getValueSize()!==4)continue;
   const sample=track.createInterpolant();
   const inverse=new Quaternion().fromArray(sample.evaluate(0)).normalize().invert();
   const limit=/Spine/.test(node.name)?.096:/Clavicle/.test(node.name)?.14:.46;
   tracks.push({node,sample,inverse,limit});
  }
  if(!tracks.length)return false;
  this.end();
  this.layers.push({tracks,age:0,length:Math.min(clip.duration,3.3),strength});
  if(this.layers.length>2)this.layers.shift();
  return true;
 }
 end(){for(const layer of this.layers)layer.release??=layer.age;}
 restore(){for(const [n,q] of this.saved)n.quaternion.copy(q);this.saved.clear();}
 clear(){this.restore();this.layers.length=0;}
 step(dt){
  this.restore();
  for(const layer of this.layers){
   const t=layer.age+=dt;
   const ease=smooth(Math.min(1,t/.34))*smooth(MathUtils.clamp((layer.length-t)/.55,0,1));
   const k=layer.release===undefined?ease:ease*(1-smooth(Math.min(1,(t-layer.release)/.29)));
   if(k<=0)continue;
   for(const {sample,node,inverse,limit} of layer.tracks){
    if(!this.saved.has(node))this.saved.set(node,node.quaternion.clone());
    const d=this.delta.fromArray(sample.evaluate(t)).normalize().premultiply(inverse);
    const angle=2*Math.acos(Math.min(1,Math.abs(d.w)));
    if(angle<1e-7)continue;
    const fraction=Math.min(layer.strength,limit/angle)*k;
    node.quaternion.multiply(this.turn.identity().slerp(d,fraction)).normalize();
   }
  }
  this.layers=this.layers.filter(l=>l.age<l.length&&(l.release===undefined||l.age-l.release<.29));
 }
}
