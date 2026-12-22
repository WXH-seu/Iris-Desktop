import {labels} from './emotion.mjs';
const $=id=>document.getElementById(id);
const menu=['lens','aperture','lineWidth','focusPlane','exposure','keyAngle','photomood','moodPower','secondMood','secondPower','backdrop','paperColor'];
export function cameraStudio({canvas,controls,camera,renderer,draw,state,seek,play,save,resetView}){
 const panel=$('photo'),note=$('photoNote'),poses=$('poseList');
 let background=null,source=null,frozen=false,enabled=false;
 const n=id=>Number($(id).value);
 function update(){
  enabled=panel.open;
  controls.enablePan=enabled;
  if(!enabled)frozen=false;
  camera.fov=enabled?2*Math.atan(12/n('lens'))*180/Math.PI:30;
  camera.updateProjectionMatrix();
  canvas.style.background=enabled?$('backdrop').value==='paper'?$('paperColor').value:$('backdrop').value==='image'&&source?'center / cover url("'+source+'")':'transparent':'transparent';
  for(const id of menu)if($(id).type==='range')$(id).nextElementSibling.textContent=$(id).value;
  $('photoPause').textContent=frozen?'继续':'定格';
  $('photoPause').setAttribute('aria-pressed',String(frozen));
  const full=!!state().studio;
  for(const id of ['aperture','lineWidth','focusPlane','exposure','keyAngle'])$(id).disabled=!full;
  $('lensHint').hidden=full;
  if(frozen&&enabled)seek(n('scrub'));
 }
 for(const id of ['photomood','secondMood']){
  for(const [k,label] of Object.entries(labels))$(id).add(new Option(label,k));
 }
 const key=()=>(state().testing?'iris.test.poses.':'iris.poses.v1.')+state().skin;
 function list(){
  try{const v=JSON.parse(localStorage.getItem(key()));return Array.isArray(v)?v:[];}catch{return [];}
 }
 function refresh(){
  poses.replaceChildren(new Option('收藏的姿势',''));
  list().forEach((v,i)=>poses.add(new Option(v.title,i)));
  frozen=false;note.textContent='';update();
 }
 panel.ontoggle=()=>{update();if(enabled)panel.scrollIntoView({block:'start',behavior:'smooth'});};
 for(const id of menu)$(id).oninput=update;
 $('photoPause').onclick=()=>{frozen=!frozen;update();};
 $('scrub').oninput=()=>{frozen=true;update();};
 $('photoImage').onchange=async e=>{
  const f=e.target.files[0];if(!f)return;
  if(!['image/jpeg','image/png','image/webp'].includes(f.type)||f.size>20*1024**2){note.textContent='请使用 20 MB 以内的 PNG、JPEG 或 WebP';return;}
  const url=URL.createObjectURL(f),img=new Image();img.src=url;
  try{await img.decode();}catch{URL.revokeObjectURL(url);note.textContent='无法解码背景图片';return;}
  if(source)URL.revokeObjectURL(source);
  background=img;source=url;$('backdrop').value='image';update();
 };
 $('photoReset').onclick=()=>{
  for(const id of menu){const el=$(id);if(el.tagName==='SELECT')el.selectedIndex=0;else el.value=el.defaultValue;}
  frozen=false;update();resetView();
 };
 $('poseSave').onclick=()=>{
  const s=state();if(!s.ready)return;
  const data=list(),title=(s.motion+' · '+(s.time||0).toFixed(2)+'s');
  data.unshift({title,index:s.index,progress:n('scrub'),pos:camera.position.toArray(),target:controls.target.toArray(),
   opts:Object.fromEntries(menu.map(k=>[k,$(k).value]))});
  localStorage.setItem(key(),JSON.stringify(data.slice(0,24)));
  refresh();poses.value='0';frozen=true;update();note.textContent='已在本机收藏，最多保留 24 个';
 };
 $('poseRemove').onclick=()=>{
  if(poses.value==='')return;
  const data=list();data.splice(Number(poses.value),1);localStorage.setItem(key(),JSON.stringify(data));refresh();
 };
 poses.onchange=async()=>{
  if(poses.value==='')return;
  const v=list()[Number(poses.value)];
  try{
   await play(v.index);
   for(const k of menu)$(k).value=v.opts[k];
   camera.position.fromArray(v.pos);controls.target.fromArray(v.target);controls.update();
   $('scrub').value=v.progress;frozen=true;update();
  }catch{note.textContent='无法恢复此姿势，请检查动作清单';}
 };
 function snapshot(){
  if(!state().ready)throw Error('请等待角色加载');
  const w=canvas.clientWidth,h=canvas.clientHeight,ratio=renderer.getPixelRatio();
  if(!w||!h)throw Error('请先显示桌宠窗口');
  const scale=Math.min(n('photoSize'),renderer.capabilities.maxTextureSize)/Math.max(w,h);
  const out=document.createElement('canvas'),ctx=out.getContext('2d');
  try{
   renderer.setPixelRatio(scale);renderer.setSize(w,h,false);draw();
   out.width=canvas.width;out.height=canvas.height;
   if($('backdrop').value==='paper'){ctx.fillStyle=$('paperColor').value;ctx.fillRect(0,0,out.width,out.height);}
   if($('backdrop').value==='image'){
    if(!background)throw Error('请先选择背景图片');
    const k=Math.max(out.width/background.width,out.height/background.height);
    const x=background.width*k,y=background.height*k;
    ctx.drawImage(background,(out.width-x)/2,(out.height-y)/2,x,y);
   }
   ctx.drawImage(canvas,0,0);
   return out;
  }finally{renderer.setPixelRatio(ratio);renderer.setSize(w,h,false);draw();}
 }
 $('photoSave').onclick=async()=>{
  const btn=$('photoSave');btn.disabled=true;
  try{
   const out=snapshot();
   const blob=await new Promise(resolve=>out.toBlob(resolve,'image/png'));
   const ok=await save(await blob.arrayBuffer());
   note.textContent=ok?'已保存 '+out.width+' × '+out.height+' PNG':'已取消';
  }catch(e){note.textContent=e.message;}finally{btn.disabled=false;}
 };
 return {refresh,snapshot,get frozen(){return frozen;},get active(){return enabled;},
  frame(t,d){if(!enabled||!d)return;
   if(!frozen)$('scrub').value=1000*t/d;
   $('stamp').textContent=t.toFixed(2)+' / '+d.toFixed(2)+' s';
  },
  moods(){return enabled?[['photomood','moodPower'],['secondMood','secondPower']].map(([id,v])=>[$(id).value,n(v)/100]):[];},
  lens(){return enabled?{width:n('lineWidth')/100,aperture:n('aperture')/10,
   focusOffset:n('focusPlane')/100,exposure:2**(n('exposure')/100),angle:n('keyAngle')*Math.PI/180}:{};}
 };
}
