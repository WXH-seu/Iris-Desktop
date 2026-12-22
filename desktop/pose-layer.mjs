import {Vector3,Quaternion,MathUtils} from 'three';

const pos=(node)=>node.getWorldPosition(new Vector3());
function rotateTo(bone,from,to){
 if(from.lengthSq()<1e-10||to.lengthSq()<1e-10)return;
 const world=new Quaternion().setFromUnitVectors(from.normalize(),to.normalize());
 const parent=bone.parent.getWorldQuaternion(new Quaternion());
 bone.quaternion.premultiply(parent.clone().invert().multiply(world).multiply(parent)).normalize();
}
// Analytical two-link solve with the source knee as pole. Keep the sole
// orientation from the clip and clamp beyond reach rather than stretching.
export function plantFoot({thigh,knee,foot},target,orientation){
 const hip=pos(thigh),mid=pos(knee),end=pos(foot);
 const a=hip.distanceTo(mid),b=mid.distanceTo(end);
 const ray=target.clone().sub(hip),length=ray.length();
 if(Math.min(a,b,length)<1e-5)return;
 const d=MathUtils.clamp(length,Math.abs(a-b)+1e-7,a+b-1e-7);
 ray.normalize();
 const x=(a*a-b*b+d*d)/(2*d);
 const pole=mid.clone().sub(hip);
 pole.addScaledVector(ray,-pole.dot(ray));
 if(pole.lengthSq()<1e-12){
  pole.set(0,0,1).applyQuaternion(orientation);
  pole.addScaledVector(ray,-pole.dot(ray));
 }
 const aim=pole.normalize().multiplyScalar(Math.sqrt(Math.max(0,a*a-x*x))).addScaledVector(ray,x);
 rotateTo(thigh,mid.sub(hip),aim);
 const pivot=pos(knee);
 rotateTo(knee,pos(foot).sub(pivot),target.clone().sub(pivot));
 foot.quaternion.copy(foot.parent.getWorldQuaternion(new Quaternion()).invert()).multiply(orientation).normalize();
}
const moodLean={thinking:.047,listening:.056,speaking:.027,answering:.028,rest:-.043,attention:.021,gesture:.034};
export class Posture {
 constructor(nodes){
  const byName=new Map(nodes.filter(Boolean).map(n=>[n.name,n]));
  const bone=name=>byName.get('Bip001'+name);
  this.pelvis=bone('Pelvis');this.chest=bone('Spine1');this.head=bone('Head');this.neck=bone('Neck');
  this.legs=['L','R'].map(side=>({thigh:bone(side+'Thigh'),knee:bone(side+'Calf'),foot:bone(side+'Foot')}));
  this.supported=!!this.pelvis?.parent&&this.legs.every(({thigh,knee,foot})=>thigh?.parent===this.pelvis&&knee?.parent===thigh&&foot?.parent===knee);
  this.joints=[this.chest,this.neck,this.head,...(this.supported?[this.pelvis,...this.legs.flatMap(l=>Object.values(l))]:[])].filter(Boolean)
   .map(node=>({node,p:new Vector3(),q:new Quaternion()}));
  this.reset();
 }
 restore(){
  if(!this.applied)return;
  for(const {node,p,q} of this.joints){node.position.copy(p);node.quaternion.copy(q);}
  this.applied=false;
 }
 reset(){
  this.restore();this.time=0;this.weight=0;this.lean=0;this.x=0;this.y=0;this.maxSlip=0;
 }
 step(dt,{state,natural,ik,gaze,camera,speechLean=0}){
  this.restore();
  this.time+=dt;
  const k=1-Math.exp(-dt*4),t=this.time;
  const targetLean=(moodLean[state]??0)+(state==='speaking'?speechLean:0);
  this.lean=MathUtils.lerp(this.lean,targetLean,k);
  this.weight=MathUtils.lerp(this.weight,natural&&ik?1:0,k);
  for(const {node,p,q} of this.joints){p.copy(node.position);q.copy(node.quaternion);}
  this.applied=true;
  if(this.supported&&ik&&this.weight>.001){
   const feet=this.legs.map(l=>({target:pos(l.foot),q:l.foot.getWorldQuaternion(new Quaternion())}));
   const side=feet[0].target.clone().sub(feet[1].target);side.y=0;
   const height=pos(this.pelvis).distanceTo(feet[0].target);
   const shift=height*.009*this.weight*(Math.sin(t*.63)+.32*Math.sin(t*1.06));
   const target=pos(this.pelvis).addScaledVector(side.normalize(),shift);
   target.y-=height*.002*this.weight*(1-Math.cos(t*.97));
   this.pelvis.position.copy(this.pelvis.parent.worldToLocal(target));
   this.legs.forEach((l,i)=>{
    plantFoot(l,feet[i].target,feet[i].q);
    this.maxSlip=Math.max(this.maxSlip,pos(l.foot).distanceTo(feet[i].target));
   });
  }
  if(this.chest){
   const breath=natural?.007*Math.sin(t*(state==='rest'?1.04:1.53)):0;
   this.chest.rotateZ(this.lean+breath);
   if(state==='speaking')this.chest.rotateY(.011*Math.sin(t*3.1));
  }
  // A camera-relative, damped look target for rigs without facial morphs.
  if(this.head&&camera){
   this.x=MathUtils.lerp(this.x,MathUtils.clamp(gaze?.x??0,-1,1)*.13,k);
   this.y=MathUtils.lerp(this.y,MathUtils.clamp(gaze?.y??0,-1,1)*.10,k);
   const nod=state==='gesture'?Math.sin(t*4.6)*.028:0;
   for(const bone of [this.neck,this.head]){
    if(!bone?.parent)continue;
    const fraction=bone===this.neck?.32:this.neck?.68:1;
    const inv=bone.parent.getWorldQuaternion(new Quaternion()).invert();
    const up=new Vector3(0,1,0).applyQuaternion(camera.quaternion).applyQuaternion(inv);
    const right=new Vector3(1,0,0).applyQuaternion(camera.quaternion).applyQuaternion(inv);
    bone.quaternion.premultiply(new Quaternion().setFromAxisAngle(up,this.x*fraction));
    bone.quaternion.premultiply(new Quaternion().setFromAxisAngle(right,(nod-this.y)*fraction)).normalize();
   }
  }
 }
}
