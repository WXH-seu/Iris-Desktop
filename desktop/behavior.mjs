export const states=Object.freeze({
 idle:'自然待机',attention:'注视',listening:'倾听输入',thinking:'思考中',speaking:'正在说话',
 answering:'正在回复',settling:'放松',rest:'安静休息',gesture:'互动',moving:'移动窗口',
 manual:'手动动作',photo:'摄影室',paused:'已暂停',off:'被动模式',loading:'正在加载'
});
const reactions={
 head:['shy','joy'],hand:['joy','care'],body:['care','calm'],greet:['joy','shy'],
 auto:['calm','care'],return:['joy','calm']
};
export function tapRegion(hit){
 if(!hit)return null;
 if(/head|hair|face|eye|brow|neck/i.test(hit))return 'head';
 if(/hand|finger|forearm|upperarm|wrist/i.test(hit))return 'hand';
 return 'body';
}
export function isTap(start,end){
 return !!start&&start.id===end.id&&end.t>=start.t&&end.t-start.t<520&&
  Math.hypot(end.x-start.x,end.y-start.y)<=5&&!start.drag;
}
export class Companion {
 constructor(random=Math.random){
  this.random=random;
  this.state='idle';this.time=0;this.age=0;this.sinceInput=0;
  this.next=30+random()*16;this.lockedUntil=0;this.cooldowns=new Map();
  this.until=0;this.after=0;
 }
 input(){
  this.sinceInput=0;
 }
 cancel(){
  this.until=this.after=0;this.touched=false;
  this.next=this.time+30+this.random()*18;
 }
 touch(zone){
  if(zone!=='auto')this.input();
  if(!Object.hasOwn(reactions,zone)||this.time<this.lockedUntil||this.time<(this.cooldowns.get(zone)??0))return false;
  this.lockedUntil=this.time+.85;
  this.cooldowns.set(zone,this.time+(zone==='auto'?22:2.6));
  this.touched=true;this.zone=zone;this.until=this.time+(zone==='greet'?3.5:2.6);
  this.next=this.time+28+this.random()*25;
  return true;
 }
 replied(){this.after=this.time+2.6;}
 step(dt,s){
  dt=Number.isFinite(dt)?Math.min(1,Math.max(0,dt)):0;
  const was=this.state;
  let next;
  if(s.photo)next='photo';
  else if(s.paused)next='paused';
  else if(s.manual)next='manual';
  else if(s.mode==='off')next='off';
  if(next){
   if(was!==next)this.cancel();
   this.state=next;this.age=0;this.input();
   return {state:next};
  }
  this.time+=dt;this.age+=dt;
  if(s.input||s.typing||s.busy||s.speaking||s.moving||s.streaming)this.input();
  else this.sinceInput+=dt;
  if(was==='rest'&&s.input&&!s.busy&&!s.typing&&!s.speaking&&!s.moving&&!s.streaming)this.touch('return');
  if(s.speaking)next='speaking';
  else if(s.streaming)next='answering';
  else if(s.busy)next='thinking';
  else if(s.moving)next='moving';
  else if(s.typing)next='listening';
  else if(this.time<this.until)next='gesture';
  else if(this.time<this.after)next='settling';
  else if(s.near)next='attention';
  else if(this.sinceInput>=90&&s.natural)next='rest';
  else if(s.natural&&s.mode==='active'&&!s.gaming&&this.time>=this.next&&this.sinceInput>12&&this.touch('auto'))next='gesture';
  else next='idle';
  if(next===was&&!(next==='gesture'&&this.touched))return {state:next};
  this.touched=false;
  this.age=0;this.state=next;
  if(was==='speaking'||was==='answering'){
   if(next==='idle'||next==='attention'){this.replied();this.state=next='settling';}
  }
  if(['thinking','answering','speaking','listening','moving'].includes(next))this.until=0;
  const result={state:next,changed:true};
  if(next==='gesture'){
   const choices=reactions[this.zone];
   result.mood=choices[Math.floor(this.random()*choices.length)];
   result.zone=this.zone;result.gesture=this.zone;
  }else if(next==='speaking'||next==='answering'||next==='thinking')result.gesture=next;
  return result;
 }
}
// Map only non-combat conversational clips, never arbitrary numbered tracks.
export function chooseClip(clips,kind,previous,random=Math.random){
 const groups={
  thinking:/^StandAct|^Stand0[13]$/i,
  speaking:/^BoardAct10|^Touch02$/i,
  answering:/^BoardAct10|^Touch02$/i,
  head:/^BoardAct020[23]|^Touch02$/i,
  hand:/^BoardAct0201|^Touch01$/i,
  body:/^BoardAct10|^Touch03$/i,
  auto:/^StandAct|^BoardAct02|^Stand0[13]$/i
 };
 const pattern=groups[kind]??/^BoardAct02|^Touch0[12]$/i;
 const pool=clips.flatMap((c,i)=>pattern.test(c.name)&&c.duration>.2?[i]:[]);
 if(!pool.length)return -1;
 if(pool.length>1&&pool.includes(previous))pool.splice(pool.indexOf(previous),1);
 return pool[Math.floor(random()*pool.length)];
}
