import {Vector3,Quaternion,MathUtils} from 'three';
import {cueFor} from './emotion.mjs';

// Channel roles verified from the two local FaceVC/EyeVC meshes.
const presets={
 calm:{mouth11:.27,mouth12:.27,eye07:.09},
 joy:{mouth07:.47,mouth11:.21,mouth12:.21,eye07:.45,eyebrow06:.34},
 shy:{mouth11:.37,mouth12:.37,eye10:.45,eyebrow03:.25},
 think:{mouth15:.39,eyebrow07:.37,eye08:.24},
 surprise:{mouth02:.47,eye04:.81,eyebrow06:.67,pupil05:.14},
 care:{eyebrow03:.64,eye10:.36,mouth11:.19,mouth12:.19},
 sleepy:{eye08:.56,eye01:.36,eyebrow03:.24,mouth04:.27}
};
const mix=MathUtils.lerp;
const clamp=x=>MathUtils.clamp(x,0,1);
const smooth=x=>{x=clamp(x);return x*x*(3-2*x);};
const chase=(x,target,k,dt)=>mix(x,target,1-Math.exp(-k*dt));
const up=new Vector3(0,1,0),right=new Vector3(1,0,0),forward=new Vector3(0,0,-1);
const axis=new Vector3(),inv=new Quaternion(),q=new Quaternion();

function channels(obj,pattern){
 return Object.entries(obj.morphTargetDictionary).filter(([name])=>pattern.test(name)).map(([name,index])=>({name,index}));
}
function blend(obj,group,values,amount){
 if(amount<=0)return;
 for(const {name,index} of group){
  const weights=obj.morphTargetInfluences;
  weights[index]=mix(weights[index],values[name]??0,clamp(amount));
 }
}
function layerBone(bone,view,yaw,pitch,roll,amount){
 if(!bone?.parent)return;
 bone.parent.getWorldQuaternion(inv).invert();
 for(const [direction,angle] of [[up,yaw],[right,-pitch],[forward,roll]]){
  axis.copy(direction).applyQuaternion(view).applyQuaternion(inv);
  bone.quaternion.premultiply(q.setFromAxisAngle(axis,angle*amount));
 }
 bone.quaternion.normalize();
}

export class ExpressionRig{
 constructor(model,nodes,random=Math.random){
  this.random=random;
  model.traverse(o=>{
   if(o.morphTargetDictionary?.mouth01!==undefined)this.face=o;
   if(o.morphTargetDictionary?.pupil01!==undefined)this.eye=o;
  });
  this.head=nodes[model.userData.anchors?.head];
  this.neck=nodes.find(n=>n?.name==='Bip001Neck');
  this.valid=!!(this.head&&this.face&&this.eye);
  if(!this.valid)return;
  this.groups={brow:channels(this.face,/^eyebrow/),lid:channels(this.face,/^eye\d/),mouth:channels(this.face,/^(cg)?mouth/),pupil:channels(this.eye,/^pupil/)};
  this.original=[this.face,this.eye].map(obj=>({obj,values:new Float64Array(obj.morphTargetInfluences.length)}));
  this.bones=[this.head,this.neck].filter(Boolean).map(obj=>({obj,base:new Quaternion()}));
  this.center=new Vector3();
  this.time=0;this.faceGain=0;this.cueEnds=0;this.cue=cueFor('');
  this.mix=Object.fromEntries(Object.keys(presets).map(k=>[k,0]));
  this.gaze={x:0,y:0,yaw:0,pitch:0,dx:0,dy:0,next:0};
  this.blinkAt=1.3+random()*2.5;this.double=false;this.blink=0;this.blinks=0;
  this.idle=0;this.nextPose=11+random()*6;this.pose=-1;this.poseStart=-10;
  this.blush=0;this.voiceGain=0;this.applied=false;this.eyeFocus=0;
 }
 express(text,cue){
  this.cue=cueFor(text,cue);this.cueEnds=this.time+this.cue.seconds;
 }
 restore(){
  if(!this.applied)return;
  for(const {obj,values} of this.original)for(let i=0;i<values.length;i++)obj.morphTargetInfluences[i]=values[i];
  for(const {obj,base} of this.bones)obj.quaternion.copy(base);
  this.applied=false;
 }
 reset(){
  this.restore();this.voiceGain=0;this.blush=0;this.faceGain=0;this.poseStart=-20;this.idle=0;
  this.eyeFocus=0;
  if(this.gaze)Object.assign(this.gaze,{x:0,y:0,yaw:0,pitch:0});
  this.cueEnds=0;this.mix&&Object.keys(this.mix).forEach(k=>this.mix[k]=0);
 }
 preview(pairs){
  if(!this.valid)return;
  const weights={};let total=0;
  for(const [key,power] of pairs)if(Object.hasOwn(presets,key)){
   total+=power;
   for(const [name,v] of Object.entries(presets[key]))weights[name]=(weights[name]??0)+v*power;
  }
  if(!total)return;
  for(const name in weights)weights[name]/=total;
  for(const group of ['brow','mouth','lid'])blend(this.face,this.groups[group],weights,clamp(total));
 }
 blinkStep(dt,sleep){
  if(this.time<this.blinkAt){this.blink=0;return;}
  const length=sleep ? .34 : .184;
  const t=(this.time-this.blinkAt)/length;
  // A low frame rate can skip the entire closed phase.
  if(t>=.39&&t-dt/length<.39){this.blink=1;return;}
  if(t<1){
   this.blink=t<.32?smooth(t/.32):1-smooth((t-.46)/.54);
  }else{
   this.blink=0;this.blinks++;
   this.double=!this.double&&this.random()<.16;
   this.blinkAt=this.time+(this.double ? .095 : 2.35+this.random()*(sleep?4.6:3.25));
  }
 }
 step(dt,{liveCue=null,prefs,camera,pointer,behavior='idle',busy=false,speaking=false,lip=null,idle=false,inactive=0,hour=new Date().getHours()}){
  if(!this.valid)return;
  this.restore();
  const {emotions,naturalIdle,followPointer,lipSync}=prefs;
  if(!emotions&&!naturalIdle&&!followPointer&&!lipSync){this.reset();return;}
  dt=Math.min(.2,Math.max(.001,dt));
  this.time+=dt;
  for(const {obj,values} of this.original)values.set(obj.morphTargetInfluences);
  for(const {obj,base} of this.bones)base.copy(obj.quaternion);
  this.applied=true;
  const quiet=idle&&!speaking&&!busy;
  const late=hour<6||hour>=23;
  this.idle=quiet?this.idle+dt:0;
  if(!quiet)this.poseStart=-20;
  if(naturalIdle&&quiet&&this.time>this.nextPose&&this.idle>6){
   this.pose=(this.pose+1+Math.floor(this.random()*3))%4;
   this.poseStart=this.time;this.nextPose=this.time+12+this.random()*16;
  }
  const phase=this.time-this.poseStart;
  const weight=naturalIdle&&quiet?smooth(phase/1.1)*(1-smooth((phase-3.1)/1.4)):0;
  const pose=[[.48,.08,.036],[-.40,.23,-.042],[.07,-.31,.023],[-.16,.06,.057]][Math.max(this.pose,0)];
  const rest=naturalIdle&&quiet&&(behavior==='rest'||(late&&inactive>55&&this.idle>10));
  const active=!!liveCue||this.time<this.cueEnds;
  const cue=liveCue??this.cue;
  const mood=busy&&!speaking?'think':active?cue.mood:rest?'sleepy':behavior==='listening'?'care':'calm';
  const amount=busy&&!speaking ? .64 : active ? cue.intensity : rest ? .56 : behavior==='listening'?.44:.22;
  const expression={};
  for(const [key,values] of Object.entries(presets)){
   const k=this.mix[key]=emotions?chase(this.mix[key],mood===key?amount:0,4.7,dt):0;
   for(const [name,value] of Object.entries(values))expression[name]=(expression[name]??0)+value*k;
  }
  const m=this.mix;
  this.blush=m.shy*.91+m.joy*.16;
  const expressionWeight=this.faceGain=emotions?chase(this.faceGain,active||busy||rest ? .83 : .27,7,dt):0;
  blend(this.face,this.groups.brow,expression,expressionWeight);
  // Retain any blink authored in the original clip.
  const shut=this.face.morphTargetInfluences[this.face.morphTargetDictionary.eye01]??0;
  blend(this.face,this.groups.lid,expression,expressionWeight*(1-clamp(shut)));
  if(naturalIdle){
   if(shut>.75)this.blinkAt=this.time+1.8+this.random()*2;
   this.blinkStep(dt,rest||m.sleepy>.35);
   blend(this.face,this.groups.lid,{eye01:1},this.blink);
  }else this.blink=0;
  blend(this.face,this.groups.mouth,expression,expressionWeight);
  if(lipSync&&lip!==null){
   blend(this.face,this.groups.mouth,lip,1);
  }
  this.voiceGain=chase(this.voiceGain,speaking?1:0,6,dt);
  const g=this.gaze;
  if(this.time>g.next){
   g.dx=(this.random()-.5)*.135;g.dy=(this.random()-.5)*.11;
   g.next=this.time+.52+this.random()*1.92;
  }
  let x=pose[0]*weight+.37*m.think-.38*m.shy;
  let y=pose[1]*weight+.29*m.think-.33*m.shy-.18*m.sleepy;
  const tracking=followPointer&&pointer&&pointer.age<3.5;
  if(tracking){
   camera.updateMatrixWorld();
   this.head.getWorldPosition(this.center).project(camera);
   const focus=1-smooth((pointer.age-2.6)/.9);
   x=mix(x,MathUtils.clamp((pointer.x-this.center.x)*1.08,-1,1),focus);
   y=mix(y,MathUtils.clamp((pointer.y-this.center.y)*1.23,-1,1),focus);
  }
  if(naturalIdle){x+=g.dx;y+=g.dy;}
  g.x=chase(g.x,x,16,dt);g.y=chase(g.y,y,16,dt);
  g.yaw=chase(g.yaw,g.x,3.5,dt);g.pitch=chase(g.pitch,g.y,3.1,dt);
  this.eyeFocus=chase(this.eyeFocus,tracking||weight>.05||m.think>.15||m.shy>.15?1:naturalIdle ? .34 : 0,7,dt);
  const px=(g.x-.28*g.yaw)*.42,py=(g.y-.28*g.pitch)*.36;
  const pupils={pupil01:Math.max(0,py),pupil02:Math.max(0,-py),pupil03:Math.max(0,px),pupil04:Math.max(0,-px),
   pupil05:m.surprise*.18,pupil06:naturalIdle ? .12+.06*Math.sin(this.time*1.22):0};
  blend(this.eye,this.groups.pupil,pupils,Math.max(this.eyeFocus,m.surprise));
  const t=this.time;
  const nod=(behavior==='listening'?.021*Math.sin(t*3.4):0)+m.joy*.052*Math.sin(t*5.1)-m.care*.033-m.sleepy*.05+m.surprise*.048;
  const talk=naturalIdle?this.voiceGain*Math.sin(t*4.5)*.013:0;
  const yaw=g.yaw*.134,pitch=g.pitch*.105+nod+talk;
  const roll=weight*pose[2]+m.think*.062-m.care*.037+m.shy*.051;
  const influence=idle||busy||speaking?1:.38;
  layerBone(this.neck,camera.quaternion,yaw,pitch,roll,.28*influence);
  layerBone(this.head,camera.quaternion,yaw,pitch,roll,this.neck ? .72*influence:influence);
 }
}
