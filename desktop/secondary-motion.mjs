import {Matrix4, Vector3, Quaternion, MathUtils} from 'three';

// Frequency (rad/s), maximum swing (radians), wind amplitude, contact group.
// Branch points retain their authored rotations. Each simulated link has one tip.
const settings={
 hair:[13,.132,.034,1], bangs:[23,.068,.019,1], skirt:[15,.094,.022,2],
 cuffs:[14,.093,.023,4], ribbon:[13,.14,.041,6], hat:[19,.068,.018,1],
 lacy:[19,.09,.021,4], decorate:[17,.146,.032,1], bell:[16,.15,.032,2],
 rope:[16,.126,.028,2], flower:[21,.063,.017,4]
};
const category=name=>name?.match(/^(hair|bangs|skirt|cuffs|ribbon|hat|lacy|decorate|bell|rope|flower)Bone/i)?.[1].toLowerCase();
const pos=(o,v)=>v.setFromMatrixPosition(o.matrixWorld);
const tmpMatrix=new Matrix4();
const axis=new Vector3(),radial=new Vector3(),tmp=new Vector3();
const q=new Quaternion(),inverse=new Quaternion(),turn=new Quaternion(),up=new Vector3(0,1,0);
const middle=new Vector3(),before=new Vector3();
const origin=new Vector3(),goal=new Vector3(),raw=new Vector3(),dst=new Vector3(),dir=new Vector3();

// Project a particle out of a capsule. Bounded corrections avoid snapping
// intentionally layered fabric to the other side of a limb.
export function pushOut(p,a,b,r,cap){
 axis.subVectors(b,a);
 const t=MathUtils.clamp(radial.subVectors(p,a).dot(axis)/(axis.lengthSq()||1),0,1);
 radial.addScaledVector(axis,-t);
 const d2=radial.lengthSq();
 if(d2>=r*r)return false;
 if(d2<1e-12){
  radial.crossVectors(axis,up);
  if(radial.lengthSq()<1e-10)radial.set(1,0,0);
  p.addScaledVector(radial.normalize(),Math.min(cap,r));
 }else{
  const d=Math.sqrt(d2);
  p.addScaledVector(radial,Math.min(r-d,cap)/d);
 }
 return true;
}

export class SecondaryMotion{
 constructor(model,nodes){
  this.model=model;
  this.links=[];this.groups={};this.contacts=[];this.adjacent=[];
  this.time=0;this.applied=false;this.initial=false;
  this.metrics={contacts:0,maxAngle:0,links:0};
  const byName=new Map(nodes.map(n=>[n.name,n]));
  const get=k=>byName.get('Bip001'+k);
  this.spines=['Spine','Spine1','Spine2'].map(get).filter(Boolean).map(bone=>({bone,base:new Quaternion()}));
  const capsule=(a,b,r,mask)=>{
   if(get(a)&&get(b))this.contacts.push({from:get(a),to:get(b),a:new Vector3(),b:new Vector3(),r,mask});
  };
  capsule('Spine','Spine2',.118,7);
  capsule('Spine2','Neck',.081,5);
  capsule('Head','Head',.072,1);
  for(const s of ['L','R']){
   capsule('Neck',s+'UpperArm',.052,5);
   capsule(s+'UpperArm',s+'Forearm',.048,7);
   capsule(s+'Forearm',s+'Hand',.038,7);
   capsule(s+'Hand',s+'Finger21',.035,7);
   capsule(s+'Thigh',s+'Calf',.071,7);
   capsule(s+'Calf',s+'Foot',.049,7);
  }
  const used=new Set();
  model.traverse(o=>o.skeleton?.bones.forEach(b=>used.add(b)));
  model.updateMatrixWorld(true);
  const map=new Map();
  model.traverse(bone=>{
   const kind=category(bone.name);
   if(!kind||!used.has(bone)||bone.children.length!==1)return;
   const tip=bone.children[0];
   if(category(tip.name)!==kind||tip.position.length()<.005)return;
   const parent=map.get(bone.parent);
   const depth=parent?parent.depth+1:0;
   const [omega,angle,wind,mask]=settings[kind];
   const link={bone,tip,kind,depth,omega,angle,wind,mask,base:new Quaternion(),
    target:pos(tip,new Vector3()),last:new Vector3(),particle:new Vector3(),velocity:new Vector3(),
    offset:new Vector3(),phase:this.links.length*.73};
   this.links.push(link);map.set(bone,link);
   this.groups[kind]=(this.groups[kind]||0)+1;
  });
  // Couple adjacent strips of the same sleeve or skirt at similar heights.
  for(const a of this.links){
   if(!['cuffs','skirt'].includes(a.kind))continue;
   const near=this.links.filter(b=>a!==b&&b.kind===a.kind&&b.depth===a.depth&&
    a.bone.parent!==b.bone&&a.target.distanceToSquared(b.target)<.0484);
   near.sort((b,c)=>a.target.distanceToSquared(b.target)-a.target.distanceToSquared(c.target));
   for(const b of near.slice(0,2))if(a.bone.id<b.bone.id)this.adjacent.push([a,b]);
  }
  this.metrics.links=this.links.length;
 }
 restore(){
  if(!this.applied)return;
  for(const l of this.links)l.bone.quaternion.copy(l.base);
  for(const s of this.spines)s.bone.quaternion.copy(s.base);
  this.applied=false;
 }
 reset(){
  this.restore();this.initial=false;this.time=0;this.breathTime=0;
  this.model.updateMatrixWorld(true);
 }
 step(dt,strength=1,idle=true,breathing=1,drag=null){
  this.restore();
  if(!Number.isFinite(dt)||dt<=0||dt>.25||strength<=0){this.reset();return;}
  this.time+=dt;
  const t=this.time,gain=MathUtils.clamp(strength,0,1)*Math.min(1,t*3);
  this.breathTime=(this.breathTime??0)+dt*breathing;
  const breath=Math.sin(this.breathTime*1.55)+.13*Math.sin(this.breathTime*3.1-.35);
  const sway=Math.sin(t*.91)*.7+Math.sin(t*.52)*.3;
  const amp=gain*(idle?1:.15);
  for(const [i,s] of this.spines.entries()){
   s.base.copy(s.bone.quaternion);
   // Local -X runs up these rigs. Flex the spine, leaving the feet planted.
   s.bone.rotateY(amp*sway*[.010,.006,-.007][i]);
   s.bone.rotateZ(amp*breath*[.002,.006,-.004][i]);
  }
  this.applied=true;
  this.model.updateMatrixWorld(true);
  for(const c of this.contacts){pos(c.from,c.a);pos(c.to,c.b);}
  const steps=Math.ceil(dt*120),h=dt/steps;
  for(const l of this.links){
   l.base.copy(l.bone.quaternion);
   pos(l.tip,l.target);
   const length=pos(l.bone,origin).distanceTo(l.target);
   l.length=length;
   if(!this.initial||l.last.distanceToSquared(l.target)>.0625){
    l.particle.copy(l.target);l.last.copy(l.target);l.velocity.set(0,0,0);
   }
   const k=l.omega*l.omega,decay=Math.exp(-1.42*l.omega*h);
   const wind=length*l.wind*(.78*Math.sin(t*1.71+l.target.y*3.4)+.22*Math.sin(t*2.34+l.phase));
   for(let j=1;j<=steps;j++){
    goal.lerpVectors(l.last,l.target,j/steps);
    if(drag){
     const leverage=Math.min(.026,length*.18);
     goal.x+=leverage*drag.x;goal.y-=leverage*drag.y;
    }
    goal.x+=wind;goal.z+=wind*.47;goal.y-=Math.min(.00085,length*.014);
    l.velocity.addScaledVector(tmp.subVectors(goal,l.particle),k*h).multiplyScalar(decay);
    l.particle.addScaledVector(l.velocity,h);
   }
   l.last.copy(l.target);
   l.offset.subVectors(l.particle,l.target).clampLength(0,length*l.angle);
  }
  for(const [a,b] of this.adjacent){
   tmp.subVectors(b.offset,a.offset).multiplyScalar(.16);
   a.offset.add(tmp);b.offset.sub(tmp);
  }
  this.initial=true;
  for(const l of this.links){
   if(l.length<1e-5)continue;
   const {bone,tip,length}=l;
   // Ancestors were solved first. Obtain the current segment direction.
   bone.updateWorldMatrix(true,false);
   pos(bone,origin);
   raw.copy(tip.position).applyMatrix4(bone.matrixWorld).sub(origin).normalize();
   dst.copy(l.target).addScaledVector(l.offset,1/(1+l.depth*.11));
   const radius=l.kind==='hair'?.014:.005;
   let hits=0;
   for(const c of this.contacts){
    if(!(l.mask&c.mask))continue;
    if(pushOut(dst,c.a,c.b,c.r+radius,length*l.angle*.56))hits++;
    if(length>.082){
     middle.lerpVectors(origin,dst,.55);before.copy(middle);
     if(pushOut(middle,c.a,c.b,c.r+radius,length*l.angle*.19)){
      dst.addScaledVector(middle.sub(before),1.45);hits++;
     }
    }
   }
   this.metrics.contacts+=hits;
   dir.subVectors(dst,origin);
   if(dir.lengthSq()<1e-10)continue;
   dir.normalize();
   turn.setFromUnitVectors(raw,dir);
   const angle=2*Math.acos(Math.min(1,Math.abs(turn.w)));
   const limit=l.angle*gain;
   const fraction=angle>1e-8?Math.min(limit/angle,gain):0;
   this.metrics.maxAngle=Math.max(this.metrics.maxAngle,angle*fraction);
   q.identity().slerp(turn,fraction);
   inverse.setFromRotationMatrix(tmpMatrix.extractRotation(bone.matrixWorld)).invert();
   turn.copy(inverse).multiply(q).multiply(inverse.invert());
   bone.quaternion.multiply(turn).normalize();
   // Keep simulation feedback local, without baking ancestors' motion into the clip.
   l.particle.copy(l.target).add(l.offset);
   if(hits)l.velocity.multiplyScalar(.74);
  }
  this.model.updateMatrixWorld(true);
 }
}
