import {states} from './behavior.mjs';
import {BehaviorRig,listenForTaps,pick} from './companion.mjs';
import {Crossfade} from './motion-blend.mjs';
import {cameraStudio} from './photo.mjs';
import {RenderBudget} from './budget.mjs';
import {decorate,icon,showSkins,highlight,motionList} from './ui-kit.mjs';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {loadVariant,shadeSelena,hasVariant} from './selena.mjs';
import {StudioLight} from './studio-light.mjs';
import {VoiceStream} from './voice-stream.mjs';
import {makeLipTrack} from './lip-sync.mjs';
import {ExpressionRig} from './expression-rig.mjs';
import {labels} from './emotion.mjs';
import {delivery,fillToneMenu,toneHint} from './delivery.mjs';
import {shapeSpeech} from './speech-tempo.mjs';
import {SecondaryMotion} from './secondary-motion.mjs';
import {unpack} from './animation.mjs';
import {PROFILES,effectiveFps,speechText,textureEstimateMiB,SpeechQueue} from './runtime.mjs';
const $=id=>document.getElementById(id);const api=window.iris;
const config=await api.invoke('config');document.body.classList.toggle('compact',config.compact);
function changeView(view){
 if(view!=='appearance'&&$('photo').open)$('photo').open=false;
 for(const page of document.querySelectorAll('.page'))page.open=page.classList.contains(view);
 for(const button of document.querySelectorAll('[data-view]'))button.setAttribute('aria-pressed',String(button.dataset.view===view));
 if(view==='sound')voiceState();
 if(view==='chat'){scroll();$('input').focus();}
}
async function voiceState(){
 const tag=$('voiceStatus');
 try{
  const state=await api.invoke('voiceStatus');
  const name=({cosy:'CosyVoice 3',qwen:'Qwen3-TTS',cosy14:'希声 · CosyVoice',qwen14:'希声 · Qwen',cosyFit:'声学补训 · Cosy',qwenFit:'声学补训 · Qwen'})[state.desktop_engine]??'GPT-SoVITS';
  const loaded=state.loaded&&(!state.loaded_engine||state.loaded_engine===state.desktop_engine);
  tag.textContent=state.ready?name+' · '+(state.fallback?'上次改用 GPT-SoVITS':loaded?'模型已加载':'按需加载'):'服务未就绪 · 试听时检查';
  tag.dataset.state=state.ready?'ok':'bad';
 }catch{tag.textContent='语音状态未知';}
}
function updatePortrait(id){
 highlight($('looks'),id);
 const src='./art/'+id+'.webp';
 document.body.style.setProperty('--portrait','url("'+src+'")');
 for(const key of ['avatar','voiceAvatar'])if($(key))$(key).src=src;
}
fillToneMenu($('voiceTone'));
function paintTone(){
 $('toneHint').textContent=spokenCue?.enabled?'正在朗读 · '+toneHint('auto',spokenCue):toneHint(prefs.voiceTone);
}
function syncPanel(){
 paintTone();
 const button=$('quickVoice');
 button.setAttribute('aria-pressed',String(prefs.voice));
 button.replaceChildren(icon(prefs.voice?'volume':'mute'),'自动朗读');
 for(const [id,label] of Object.entries({scale:n=>n+'%',speed:n=>n+'×',volume:n=>Math.round(n*100)+'%'})){
  const paint=()=>document.querySelector('output[for="'+id+'"]').textContent=label($(id).value);
  if(!$(id).dataset.readout){
   $(id).dataset.readout='on';$(id).addEventListener('input',paint);
  }
  paint();
 }
}
$('engine').value=config.engine??'openclaw';
$('engine').onchange=async()=>{const select=$('engine');select.disabled=true;try{await api.invoke('control',{action:'engine',value:select.value});}catch(e){activity(e.message);}finally{select.disabled=false;}};
let studio=null,secondary=null,studioTime=0;
let behavior=null,fade=null,typingAt=-Infinity,movedAt=-Infinity,streaming=false;
let expression=null,lipTrack=null,spokenCue=null;
const pointer={x:0,y:0,at:-Infinity};
document.addEventListener('pointermove',e=>{
 const rect=canvas.getBoundingClientRect();
 if(!rect.width||!rect.height)return;
 pointer.x=2*(e.clientX-rect.left)/rect.width-1;
 pointer.y=1-2*(e.clientY-rect.top)/rect.height;
 pointer.at=performance.now();
},{passive:true});
const defaults={voiceTone:'auto',behaviorMode:"normal",gestures:true,footLock:true,tapFeedback:true,lipSync:true,emotions:true,naturalIdle:true,followPointer:true,lighting:'daylight',dynamics:'natural',selenaHD:true,fps:30,speed:1,volume:1,paused:false,effects:false,voice:false,scale:100,idleFps:12,quality:'balanced',profile:'companion'};const prefs=Object.fromEntries(Object.entries(defaults).map(([k,v])=>[k,config.settings[k]??v]));const clipCache=new Map();let audioGeneration=0,audioUrl,measuredFps=0,audioDone,windowHidden=false,preparingSpeech=false,lastInteraction=performance.now(),textureMiB=0;
const speechQueue=new SpeechQueue(playSpeech,stopCurrentAudio);
for(const event of ['pointerdown','pointermove','keydown','wheel'])document.addEventListener(event,()=>{lastInteraction=performance.now();},{passive:true});
let catalog=[],gltf,model,mixer,manifest,nodes=[],activeAction,selectedIndex=0,idleIndex=0,ready=false,loadGeneration=0,playGeneration=0,activeGeneration=0,currentAudio,busy=false,lastReply='',activeMessage,activeRun,frameCount=0,faceUniforms=[],faceTextures=[],faceEvents=[],defaultFace;const toolEvents=[];
const canvas=$('stage'),renderer=new THREE.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:'low-power'});renderer.setPixelRatio(Math.min(devicePixelRatio,prefs.quality==='low'?1:1.25));renderer.setClearColor(0,0);renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.NoToneMapping;
canvas.style.height='calc(100% - 100px)';
document.querySelector('.pet-label').style.webkitAppRegion='drag';document.querySelector('.pet-label').style.pointerEvents='auto';
const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(30,1,.01,100);camera.position.set(0,1,5);
scene.add(new THREE.HemisphereLight(0xfff5ff,0x9695bd,2.2));const key=new THREE.DirectionalLight(0xffffff,2.5);key.position.set(-3,5,4);scene.add(key);
const controls=new OrbitControls(camera,canvas);controls.enablePan=false;controls.enableDamping=true;controls.minDistance=.5;controls.maxDistance=50;controls.target.set(0,1,0);
let cameraBase=5,fullDistance=5,baseRatio=1;
const budget=new RenderBudget();
let limits={cap:Infinity,fps:60,label:'正常'};
const photo=cameraStudio({canvas,camera,controls,renderer,draw:drawFrame,play,
 save:png=>api.invoke('savePhoto',png),resetView:()=>ready&&portraitView(false),
 state:()=>({testing:config.selfTest,skin:$('skin').value,index:selectedIndex,time:activeAction?.time,motion:manifest?.clips[selectedIndex]?.name,studio,ready}),
 seek(progress){
  if(!ready||!activeAction)return;
  restoreLayers();behavior?.stop();fade?.settle();
  const clip=activeAction.getClip();
  mixer.stopAllAction();activeAction.reset().stopFading().setEffectiveWeight(1).play();
  activeAction.time=Math.max(0,Math.min(clip.duration-.0001,clip.duration*progress/1000));
  mixer.update(0);
  expression?.step(.001,{prefs,camera,idle:false});
  expression?.preview(photo.moods());
 }
});
$('photo').addEventListener('toggle',()=>{
 if(!ready)return;
 if(photo.active&&!photo.frozen){
  restoreLayers();behavior.stop();
 }else if(!photo.active&&activeAction?.paused&&selectedIndex!==idleIndex&&!manifest.clips[selectedIndex]?.loop){
  play(idleIndex).catch(e=>activity(e.message));
 }
 updateBehaviorUI();
});
function currentFps(now){
 if(document.hidden||windowHidden)return 0;
 if(photo.active)return Math.min(60,Math.max(prefs.fps,30));
 return Math.min(limits.fps,effectiveFps({hidden:false,paused:prefs.paused,busy:busy||preparingSpeech,
  speaking:!!currentAudio&&!currentAudio.paused,now,lastInteraction,prefs}));
}
async function adapt(){
 const metrics=await api.invoke('budget');
 if(!ready)return;
 limits=budget.update({adaptive:config.adaptive,photo:photo.active,profile:prefs.profile,
  preparing:preparingSpeech||metrics.loading,free:metrics.free,busyGpu:metrics.busyGpu,
  interacting:!prefs.paused&&!windowHidden&&!document.hidden&&performance.now()-lastInteraction<7000,measured:measuredFps,target:prefs.fps});
 const next=Math.min(baseRatio,limits.cap);
 if(next!==renderer.getPixelRatio()){
  renderer.setPixelRatio(next);resize();
  if(next<baseRatio){clipCache.clear();renderer.renderLists.dispose();}
 }
 $('budgetStatus').textContent=limits.label+' · '+measuredFps+' FPS · '+next.toFixed(2)+'×';
}
const fullTarget=new THREE.Vector3();
function portraitView(close){
 const headIndex=model?.userData.anchors?.head;
 if(close&&headIndex===undefined)return;
 if(close){
  nodes[headIndex].getWorldPosition(controls.target);
  controls.target.y-=$('skin').value.endsWith('9371') ? .035 : .135;
  cameraBase=Math.max(1.48,.76/camera.aspect);
 }else{
  cameraBase=fullDistance;
  controls.target.copy(fullTarget);
 }
 $('portraitView').setAttribute('aria-pressed',String(close));
 $('portraitView').textContent=close?'看全身':'看近景';
 camera.position.copy(controls.target).add(new THREE.Vector3(0,0,-cameraBase*100/prefs.scale));
 controls.update();
}
function resize(){const r=canvas.getBoundingClientRect();renderer.setSize(r.width,r.height,false);camera.aspect=r.width/r.height;camera.updateProjectionMatrix();}new ResizeObserver(resize).observe($('pet'));resize();
function petState(s){$('petState').textContent=s;}
function restoreLayers(){
 secondary?.restore();expression?.restore();behavior?.restore();
}
function behaviorState(){
 if(!ready)return 'loading';
 if(photo.active)return 'photo';
 if(prefs.paused)return 'paused';
 if(selectedIndex!==idleIndex)return 'manual';
 return prefs.behaviorMode==='off'?'off':behavior?.brain.state??'idle';
}
function interaction(zone){
 if(!ready||photo.active||prefs.paused||busy||preparingSpeech||currentAudio)return;
 if(zone!=='greet'&&!prefs.tapFeedback)return;
 if(selectedIndex!==idleIndex||prefs.behaviorMode==='off'){
  if(zone==='greet'&&selectedIndex===idleIndex){
   const i=manifest.clips.findIndex(c=>!c.loop&&/BoardAct0201|Touch02/.test(c.name));
   if(i>=0)play(i).catch(console.error);
  }
  return;
 }
 if(behavior?.brain.touch(zone)){
  lastInteraction=performance.now();petState(({head:'嗯？',hand:'你好呀。',body:'我在听。',greet:'我在，指挥官。'})[zone]);
 }
}
listenForTaps(canvas,camera,()=>ready&&prefs.tapFeedback&&!photo.active&&!prefs.paused&&prefs.behaviorMode!=='off'?model:null,interaction);
$('input').addEventListener('input',()=>{typingAt=$('input').value.trim()?performance.now():-Infinity;});
$('input').addEventListener('blur',()=>{typingAt=-Infinity;});
$('returnIdle').onclick=()=>{if(ready)play(idleIndex).catch(e=>activity(e.message));};
function updateBehaviorUI(){
 const key=behaviorState(),label=states[key];
 if($('behaviorStatus').textContent!==label)$('behaviorStatus').textContent=label;
 $('returnIdle').disabled=!ready||selectedIndex===idleIndex||photo.active;
 $('footLock').disabled=!behavior?.posture.supported||!prefs.naturalIdle||prefs.behaviorMode==='off';
 $('gestures').disabled=$('tapFeedback').disabled=prefs.behaviorMode==='off';
 const note=photo.active?'摄影室已接管动作，收起后恢复互动。':prefs.behaviorMode==='off'?'保留原始动作与已有表情设置。':selectedIndex!==idleIndex?'手动动作优先，结束后恢复互动。':!behavior?.posture.supported?'当前骨架不支持锁足，保留原有下肢动作。':'轻点头部、手臂或身体互动。拖动旋转视角。';
 if($('behaviorNote').textContent!==note)$('behaviorNote').textContent=note;
}
function activity(s){$('activity').textContent=s;}
function richText(target,text){target.replaceChildren();const parts=String(text).split(/(\*\*[^*\n]+\*\*|`[^`\n]+`)/g);for(const part of parts){if(part.startsWith('**')&&part.endsWith('**')){const strong=document.createElement('strong');strong.textContent=part.slice(2,-2);target.append(strong);}else if(part.startsWith('`')&&part.endsWith('`')){const code=document.createElement('code');code.textContent=part.slice(1,-1);target.append(code);}else target.append(document.createTextNode(part));}}
function telemetry(){updateBehaviorUI();return api.invoke('telemetry',{behaviorState:behaviorState(),behaviorLabel:states[behaviorState()],footLockAvailable:!!behavior?.posture.supported,effectiveFps:currentFps(performance.now()),budgetLabel:limits.label,textureEstimateMiB:textureMiB,geometryCount:renderer.info.memory.geometries,textureCount:renderer.info.memory.textures,queuedSpeech:speechQueue.pending.length,preparingSpeech,ready,skin:$('skin').value,motion:selectedIndex,motionName:manifest?.clips[selectedIndex]?.name,motions:manifest?.clips.map((c,i)=>({index:i,name:c.name,duration:c.duration,loop:c.loop}))??[],skins:catalog.map(e=>({id:e.id,name:e.name})),busy,speaking:!!currentAudio&&!currentAudio.paused,measuredFps,...prefs});}
function clearAudio(){
 if(currentAudio)currentAudio.onended=currentAudio.onerror=null;
 if(currentAudio){currentAudio.pause();currentAudio.removeAttribute?.('src');currentAudio.load?.();}
 currentAudio=null;lipTrack=null;
 if(spokenCue?.enabled&&expression)expression.cueEnds=expression.time;
 spokenCue=null;paintTone();
 if(audioUrl)URL.revokeObjectURL(audioUrl);
 audioUrl=null;audioDone?.();audioDone=null;
 if(expression?.applied){secondary?.restore();expression.restore();}
}
function stopCurrentAudio(){
 audioGeneration++;chunkReceiver=null;preparingSpeech=false;clearAudio();behavior?.brain.cancel();
 api.invoke('stopSpeech').catch(()=>{});petState('在这里，陪着你');
}
function stopAudio(){const active=currentAudio||preparingSpeech;speechQueue.clear();if(active)activity('');}
function applyEffects(){model?.traverse(o=>{if(o.userData.irisEffect)o.visible=prefs.effects;});}
async function updateSettings(values){const previousQuality=prefs.quality,previousHD=prefs.selenaHD,previousLight=prefs.lighting;if(values.profile&&PROFILES[values.profile])values={...PROFILES[values.profile],...values};await api.invoke('settings',values);Object.assign(prefs,values);
 if('dynamics' in values)secondary?.reset();
 if(['gestures','behaviorMode','footLock','naturalIdle','tapFeedback'].some(k=>k in values)){
  restoreLayers();behavior?.stop();
 }
 if(['lipSync','emotions','naturalIdle','followPointer'].some(k=>k in values)){
  secondary?.restore();expression?.reset();
 }
 if('scale'in values){$('scale').value=values.scale;const dir=camera.position.clone().sub(controls.target).normalize();camera.position.copy(controls.target).addScaledVector(dir,cameraBase*100/values.scale);}if('voice'in values){$('voice').checked=values.voice;if(!values.voice)stopAudio();}if('volume'in values&&currentAudio)currentAudio.volume=values.volume;applyEffects();for(const id of ['voiceTone','behaviorMode','gestures','footLock','tapFeedback','fps','speed','volume','paused','effects','idleFps','quality','profile','selenaHD','lighting','dynamics','lipSync','emotions','naturalIdle','followPointer'])if($(id)){$(id).type==='checkbox'?$(id).checked=prefs[id]:$(id).value=prefs[id];}syncPanel();const lightingChanged=(previousLight==='classic')!==(prefs.lighting==='classic');
 if(previousQuality!==prefs.quality||((previousHD!==prefs.selenaHD||(prefs.selenaHD&&lightingChanged))&&hasVariant($('skin').value)))await loadSkin($('skin').value);await telemetry();return true;}
function message(role,text='',error=false){$('messages').querySelector('.welcome')?.remove();const el=document.createElement('div');el.className=`message ${role}${error?' error':''}`;const label=document.createElement('div');label.className='role';label.textContent=role==='user'?'YOU':'IRIS';const body=document.createElement('div');body.className='body';richText(body,text);el.append(label,body);$('messages').append(el);scroll();return {el,body};}
function scroll(){$('messages').scrollTop=$('messages').scrollHeight;}
function extract(m){if(typeof m?.content==='string')return m.content;return (m?.content??[]).filter(c=>c.type==='text').map(c=>c.text).join('\n');}
let speechContext,chunkReceiver;
async function playSpeech({text,cue}){
 if(!text)return {started:false};
 if(preparingSpeech||currentAudio)stopCurrentAudio();
 const generation=audioGeneration;preparingSpeech=true;
 const plan=delivery(text,cue,prefs.voiceTone);
 function begin(){
  preparingSpeech=false;spokenCue={text,...plan};
  expression?.express(text,plan.cue);
  paintTone();activity('');telemetry().catch(console.error);
 }
 function decode(wav){
  return shapeSpeech(Uint8Array.from(atob(wav),c=>c.charCodeAt(0)),plan);
 }
 try{
  petState('正在准备语音');activity('正在合成，可随时停止…');
  let stream,finishedStream;
  chunkReceiver=({generation:id,wav})=>{
   if(id!==generation||generation!==audioGeneration)return;
   if(!stream){
    speechContext??=new AudioContext();
    stream=currentAudio=new VoiceStream(speechContext,prefs.volume,expression&&prefs.lipSync);
    lipTrack=stream;
    finishedStream=new Promise(resolve=>{audioDone=resolve;});
    stream.onstart=begin;
    stream.onended=()=>{
     if(generation!==audioGeneration||currentAudio!==stream)return;
     clearAudio();petState('在这里，陪着你');behavior?.brain.replied();
    };
   }
   stream.append(decode(wav));
  };
  const [b64,units]=await Promise.all([api.invoke('speakStream',{text,generation}),
   expression&&prefs.lipSync?api.invoke('speechUnits',text).catch(()=>[]):[]]);
  if(generation!==audioGeneration)return {started:false};
  if(b64===null){
   if(!stream)throw Error('未收到语音分段');
   await stream.seal();
   return {started:generation===audioGeneration,finished:finishedStream};
  }
  const bytes=decode(b64);
  if(expression&&prefs.lipSync){
   try{lipTrack=makeLipTrack(bytes,Array.isArray(units)?units:[]);}
   catch(error){console.warn('口型分析失败，继续朗读',error);}
  }
  audioUrl=URL.createObjectURL(new Blob([bytes],{type:'audio/wav'}));
  const audio=currentAudio=new Audio(audioUrl);audio.volume=prefs.volume;
  const finished=new Promise(resolve=>{audioDone=resolve;});
  audio.onended=audio.onerror=()=>{
   if(generation!==audioGeneration||currentAudio!==audio)return;
   preparingSpeech=false;clearAudio();petState('在这里，陪着你');behavior?.brain.replied();
  };
  await audio.play();
  if(generation!==audioGeneration||currentAudio!==audio)return {started:false};
  begin();
  return {started:true,finished};
 }catch(e){
  if(generation===audioGeneration){
   preparingSpeech=false;clearAudio();activity('语音暂不可用：'+e.message.replace(/^Error invoking remote method 'iris': (?:\w*Error: )?/,''));petState('在这里，陪着你');
  }
  return {started:false};
 }finally{
  if(generation===audioGeneration)chunkReceiver=null;
 }
}
async function speak(text,cue){return (await speechQueue.manual({text:speechText(text),cue})).started;}
function autoSpeak(text,cue){text=speechText(text);if(text)speechQueue.enqueue({text,cue});}

function addRead(el,text,cue){el.el.querySelector('.read')?.remove();const read=document.createElement('button');read.className='read';read.append(icon('volume'),'朗读');read.onclick=()=>speak(text,cue);el.el.append(read);}
function finish(el,text,cue){behavior?.brain.replied();expression?.express(text,cue);richText(el.body,text);lastReply=text;addRead(el,text,cue);scroll();}
function dispose(){if(!model)return;
 restoreLayers();behavior?.stop();behavior=null;fade=null;
 secondary?.reset();secondary=null;expression?.reset();expression=null;studio?.dispose();studio=null;studioTime=0;
 mixer?.stopAllAction();mixer?.uncacheRoot(model);scene.remove(model);const materials=new Set(),textures=new Set();model.traverse(o=>{o.geometry?.dispose();for(const m of [].concat(o.material??[])){materials.add(m);for(const v of Object.values(m))if(v?.isTexture)textures.add(v);}});materials.forEach(m=>m.dispose());const skeletons=new Set();model.traverse(o=>{if(o.skeleton)skeletons.add(o.skeleton);});skeletons.forEach(s=>s.dispose());for(const texture of new Set([...textures,...faceTextures])){texture.dispose();texture.image?.close?.();}renderer.renderLists.dispose();model=null;}
async function loadSkin(id){const generation=++loadGeneration;ready=false;behavior?.pending?.abort();lastInteraction=performance.now();api.invoke('stage',{stage:'model_loading',skin:id});petState('正在换装');const entry=catalog.find(v=>v.id===id)??catalog[0];if(!entry)throw Error('本地资源尚未下载');
 $('skin').value=entry.id;const base=`./assets/${entry.id}/`;const m=await (await fetch(base+'manifest.json')).json();const {asset:loaded,mode}=await loadVariant(new GLTFLoader(),base,entry,m,prefs);if(generation!==loadGeneration){loaded.scene.traverse(o=>{o.geometry?.dispose();for(const mat of [].concat(o.material??[])){for(const v of Object.values(mat))if(v?.isTexture)v.dispose();mat.dispose();}});return;}dispose();clipCache.clear();activeAction=null;gltf=loaded;manifest=m;nodes=await Promise.all(gltf.parser.json.nodes.map((_,i)=>gltf.parser.getDependency('node',i)));model=gltf.scene;scene.add(model);
 // Read Unity material metadata while keeping the renderer independent of Huaxu's shaders.
 model.traverse(o=>{if(o.isMesh){o.frustumCulled=false;const mats=[].concat(o.material);for(const mat of mats){const metadata=mat.userData;const render=metadata?.render;mat.roughness=1;mat.metalness=0;mat.side=THREE.DoubleSide;if(render){o.renderOrder=render.renderOrder??0;mat.depthWrite=render.depthWrite??true;mat.alphaTest=render.alphaTest??0;}if(mat.map)mat.map.colorSpace=THREE.SRGBColorSpace;mat.needsUpdate=true;}}});
 faceUniforms=[];faceTextures=[];faceEvents=[];defaultFace=undefined;
 const faces=model.userData.faces;
 if(faces){
  faceTextures=await Promise.all(faces.textures.map(i=>gltf.parser.getDependency('texture',i)));faceTextures.forEach(t=>{t.colorSpace=THREE.SRGBColorSpace;t.needsUpdate=true;});
  nodes[faces.node]?.traverse(o=>{if(!o.isMesh||!o.geometry.attributes.uv1)return;o.geometry.setAttribute('irisFaceUv',o.geometry.attributes.uv1);
   for(const mat of [].concat(o.material)){const face=mat.userData.shader?.textures?._FaceMap;if(!face)continue;defaultFace=faceTextures[faces.textures.indexOf(face.index)]??faceTextures[0];const uniform={value:defaultFace};faceUniforms.push(uniform);
    mat.onBeforeCompile=shader=>{shader.uniforms.irisFaceMap=uniform;shader.vertexShader='attribute vec2 irisFaceUv; varying vec2 vIrisFaceUv;\n'+shader.vertexShader;shader.vertexShader=shader.vertexShader.replace('#include <uv_vertex>','#include <uv_vertex>\nvIrisFaceUv=irisFaceUv;');shader.fragmentShader='uniform sampler2D irisFaceMap; varying vec2 vIrisFaceUv;\n'+shader.fragmentShader;shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>','#include <map_fragment>\nvec4 irisFace=texture2D(irisFaceMap,vIrisFaceUv); diffuseColor.rgb=mix(diffuseColor.rgb,irisFace.rgb,irisFace.a);');};mat.customProgramCacheKey=()=> 'iris-face-overlay-v1';mat.needsUpdate=true;
   }
  });
 }
 const advanced=mode&&prefs.quality!=='low';
 if(advanced&&prefs.lighting!=='classic')studio=new StudioLight(renderer,model,nodes,entry.id,prefs.quality);
 else if(mode)shadeSelena(model,entry.id);
 $('studioSettings').style.display=mode?'flex':'none';
 $('lighting').disabled=$('dynamics').disabled=!advanced;
 $('budgetNote').hidden=!!advanced;
 $('selenaHD').parentElement.style.display=hasVariant(entry.id)?'':'none';
 $('portraitView').hidden=!hasVariant(entry.id);
 optimizeTextures();
 const context=manifest.contexts.menu??manifest.contexts.dorm??Object.values(manifest.contexts)[0];for(const index of context.hiddenNodes??[])if(nodes[index])nodes[index].visible=false;
 model.traverse(o=>{if(o.isMesh&&[].concat(o.material).every(m=>['effect','sparkle'].includes(m.userData.family))){o.userData.irisEffect=true;o.visible=prefs.effects;}});
 mixer=new THREE.AnimationMixer(model);fade=new Crossfade(mixer);
 behavior=new BehaviorRig(nodes,manifest.clips,base);
 mixer.addEventListener('finished',e=>{
  const token=activeGeneration;
  if(!ready||e.action!==activeAction||selectedIndex===idleIndex||photo.active)return;
  queueMicrotask(()=>{if(token===playGeneration&&generation===loadGeneration&&ready&&activeAction===e.action)play(idleIndex).catch(console.error);});
 });
 const select=$('motion');motionList(select,manifest.clips);
 const initial=context.entry?.clip??manifest.clips.findIndex(c=>/UiStand1|Idle|Stand1|Stand02/i.test(c.name));selectedIndex=Math.max(0,initial);idleIndex=selectedIndex;select.value=String(selectedIndex);await play(selectedIndex);if(generation!==loadGeneration)return;mixer.update(.001);model.updateMatrixWorld(true);
 const box=new THREE.Box3();model.traverseVisible(o=>{if(o.isMesh)box.union(new THREE.Box3().setFromObject(o));});const size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3());
 if(entry.id.startsWith('r5sailinnamd')&&model.userData.anchors?.head!==undefined){const head=nodes[model.userData.anchors.head].getWorldPosition(new THREE.Vector3());size.y=Math.max(.2,head.y-box.min.y+.18);center.x=head.x;center.y=box.min.y+size.y/2;size.x=Math.min(size.x,size.y*.55);}
 controls.target.copy(center);cameraBase=Math.max(size.y*(entry.id.includes('fox')?.95:.78),size.x*.8/camera.aspect)/Math.tan(THREE.MathUtils.degToRad(15));camera.position.set(center.x,center.y,center.z-cameraBase*100/Number($('scale').value));camera.near=.01;camera.far=Math.max(100,cameraBase*10);camera.updateProjectionMatrix();controls.update();
 if(advanced)secondary=new SecondaryMotion(model,nodes);
 if(hasVariant(entry.id)){
  const rig=new ExpressionRig(model,nodes);
  if(rig.valid)expression=rig;
 }
 if(spokenCue)expression?.express(spokenCue.text,spokenCue.cue);
 lifeSettings.style.display=expression?'flex':'none';
 $('lipSlot').hidden=$('moods').hidden=!expression;
 updatePortrait(entry.id);
 fullDistance=cameraBase;fullTarget.copy(controls.target);
 $('portraitView').textContent='看近景';$('portraitView').setAttribute('aria-pressed','false');
 ready=true;$('photoMix').hidden=!expression;photo.refresh();api.invoke('stage',{stage:'model_ready',skin:entry.id});petState('在这里，陪着你');$('assetStatus').textContent=`${entry.name}${mode?' · '+mode:''} · ${manifest.clips.length} 段本地动作`;prefs.skin=entry.id;await api.invoke('settings',{skin:entry.id});await telemetry();
}
async function play(index){if(!manifest)return;const entry=catalog.find(e=>e.id===$('skin').value)??catalog[0];const desc=manifest.clips[index];if(!desc)return;const generation=loadGeneration;
 const playId=++playGeneration;
 if(clipCache.has(index)){const cached=clipCache.get(index);return activate(index,cached.clip,cached.events);}
 const data=await (await fetch(`./assets/${entry.id}/${desc.file}`)).json();if(generation!==loadGeneration||playId!==playGeneration)return;const tracks=[];
 for(const track of data.tracks){const node=nodes[track.node];if(!node)continue;const {times,values}=unpack(track,data.packing);if(track.property==='weights'){node.traverse(o=>{if(o.morphTargetInfluences)tracks.push(new THREE.NumberKeyframeTrack(`${o.uuid}.morphTargetInfluences[${track.target??0}]`,times,values));});}else{const type=track.property==='quaternion'?THREE.QuaternionKeyframeTrack:THREE.VectorKeyframeTrack;tracks.push(new type(`${node.uuid}.${track.property}`,times,values));}}
 const events=(data.events??[]).filter(e=>e.face!==undefined);const clip=new THREE.AnimationClip(desc.name,desc.duration,tracks);clipCache.set(index,{clip,events});
 if(clipCache.size>8){const oldest=clipCache.keys().next().value;clipCache.delete(oldest);}return activate(index,clip,events);
}
function activate(index,clip,events){
 restoreLayers();behavior?.stop();secondary?.reset();faceEvents=events;
 const desc=manifest.clips[index],action=mixer.clipAction(clip);
 activeAction=action;activeGeneration=playGeneration;
 action.setLoop(desc.loop?THREE.LoopRepeat:THREE.LoopOnce,desc.loop?Infinity:1);
 action.clampWhenFinished=true;fade.select(action);
 selectedIndex=index;$('motion').value=String(index);
 if(photo.active||prefs.paused){fade.settle();mixer.update(0);}
 if(ready&&index===idleIndex&&!busy&&!currentAudio)petState('在这里，陪着你');
 telemetry();return clip.tracks.length;
}
function optimizeTextures(){const textures=new Set(faceTextures);model.traverse(o=>{for(const mat of [].concat(o.material??[]))for(const value of Object.values(mat))if(value?.isTexture)textures.add(value);});const cap=prefs.quality==='low'?1024:prefs.quality==='balanced'?2048:Infinity;const resized=new Map();for(const texture of textures){const image=texture.image;if(image?.width&&Math.max(image.width,image.height)>cap){if(!resized.has(image)){const ratio=cap/Math.max(image.width,image.height),canvas=new OffscreenCanvas(Math.max(1,Math.round(image.width*ratio)),Math.max(1,Math.round(image.height*ratio)));canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);resized.set(image,canvas);}texture.image=resized.get(image);texture.needsUpdate=true;}}for(const image of resized.keys())image.close?.();textureMiB=textureEstimateMiB(textures);const hd=prefs.selenaHD&&hasVariant($('skin').value)&&prefs.quality!=='low';
 const ratio=hd?(prefs.quality==='balanced'?1.5:2):Math.min(devicePixelRatio,prefs.quality==='low'?1:prefs.quality==='balanced'?1.25:1.5);
 baseRatio=ratio;renderer.setPixelRatio(Math.min(ratio,limits.cap));resize();}
function advanceFrame(dt,elapsed=dt){
 if(!mixer)return;
 restoreLayers();fade.step(dt);
 mixer.update(dt);
 studioTime+=dt;
 const idle=selectedIndex===idleIndex;
 const speaking=!!currentAudio&&!currentAudio.paused&&!currentAudio.ended;
 const now=performance.now();
 pointer.age=(now-pointer.at)/1000;
 const prior=behavior.brain.state;
 behavior.step(elapsed,{
  photo:photo.active,manual:!idle,paused:prefs.paused,busy:busy||preparingSpeech,
  speechLean:spokenCue?.enabled&&prefs.gestures?spokenCue.lean:0,
  speaking,streaming,input:now-lastInteraction<350,typing:now-typingAt<2200,moving:now-movedAt<290
 },{prefs,camera,pointer,expression});
 if(prior!==behavior.brain.state){
  updateBehaviorUI();
  if(!busy&&!preparingSpeech&&!speaking&&!photo.active){
   if(behavior.brain.state==='rest')petState('安静休息中');
   else if(behavior.brain.state==='listening')petState('我在听。');
   else if(['rest','gesture','listening','moving'].includes(prior))petState('在这里，陪着你');
  }
 }
 if(expression){
  const liveCue=speaking&&spokenCue?.enabled&&!photo.active?spokenCue.cue:null;
  expression.step(elapsed,{liveCue,prefs,camera,pointer,idle,behavior:behavior.brain.state,inactive:(now-lastInteraction)/1000,
   busy:(busy&&!streaming)||preparingSpeech,speaking,lip:speaking&&lipTrack?lipTrack.at(currentAudio.currentTime):null});
 }
 if(photo.active)expression?.preview(photo.moods());
 if(secondary&&prefs.dynamics!=='off'){
  const m=expression?.mix;
  secondary.step(Math.min(dt,.24),prefs.dynamics==='gentle' ? .48 : 1,idle,m?1+.26*m.joy+.32*m.surprise-.25*m.sleepy:1,photo.active||!idle||prefs.behaviorMode==='off'?null:behavior.drag);
 }
}
function drawFrame(view=camera){
 if(studio){
  studio.uniforms.irisBlush.value=expression?.blush??0;
  const blink=expression?.blink??0,t=expression?.time??0,m=expression?.mix;
  const gaze=expression?.gaze;
  const wink=Math.sin(t*2.9)*Math.min(blink,1-blink)*.19;
  studio.uniforms.irisMicro.value.set(wink,Math.max(0,-(gaze?.y??0))*.085*(1-blink),
   (m?.joy??0)*.042*Math.sin(t*2.1),(m?.think??0)*.072);
  studio.uniforms.irisConvergence.value=(expression?.eyeFocus??0)*Math.min(.055,.07/Math.max(.5,controls.getDistance()));
  studio.render(renderer,scene,view,prefs.lighting,studioTime,photo.lens());
 }
 else renderer.render(scene,view);
}
let previous=performance.now(),lastRender=0;function tick(now){requestAnimationFrame(tick);const fps=currentFps(now);if(!fps){previous=now;return;}if(now-lastRender<1000/fps)return;const elapsed=(now-previous)/1000,delta=Math.min(elapsed,.15);previous=now;lastRender=now;if((!prefs.paused||photo.active)&&ready&&!photo.frozen)advanceFrame(delta*prefs.speed,elapsed);
 if(ready)photo.frame(activeAction?.time,activeAction?.getClip().duration);let face=defaultFace;for(const event of faceEvents)if(event.time<=(activeAction?.time??0))face=faceTextures[event.face]??face;for(const uniform of faceUniforms)uniform.value=face;controls.update();drawFrame();frameCount++;}requestAnimationFrame(tick);
let counted=0;setInterval(()=>{measuredFps=frameCount-counted;counted=frameCount;adapt().catch(console.error);telemetry();},1000);
async function remoteControl(action,value){
 lastInteraction=performance.now();
 switch(action){
  case 'settings':if(value.skin){if(!catalog.some(e=>e.id===value.skin))throw Error('未找到此形象');await loadSkin(value.skin);}return updateSettings(value);
  case 'skin':if(!catalog.some(e=>e.id===value))throw Error('未找到此形象');await loadSkin(value);return true;
  case 'idle':if(photo.active)throw Error('请先收起摄影室');if(!ready)throw Error('模型尚未就绪');await play(idleIndex);return true;
  case 'motion':if(!Number.isInteger(value)||!manifest.clips[value])throw Error('无效动作');await play(value);return true;
  case 'resetCamera':$('resetCamera').click();return true;
  case 'greet':$('greet').click();return true;
  case 'speak':return {played:await speak(value)};
  case 'stopAudio':stopAudio();return true;
  case 'abort':$('abort').click();return true;
  case 'query':case 'chat':{if(busy)throw Error('上一条仍在处理，请先停止或等待完成');const response=await submit(value);if(!response?.accepted)throw Error(response?.error??'操作未执行');return response;}
  default:throw Error('不支持的操作');
 }
}
async function submit(text){text=text.trim();lastInteraction=performance.now();if(!text)return;if(busy){activity('上一条仍在处理，可先点击停止。');return;}activeRun=null;message('user',text);$('input').value='';busy=true;$('send').disabled=true;activity(/^\/pgr(?:\s|$)/i.test(text)?'正在直接查询…':'正在听你说…');petState('正在思考');streaming=false;typingAt=-Infinity;
 try{if(/^\/pgr(?:\s|$)/i.test(text)){const result=await api.invoke('pgr',text);const el=message('assistant');finish(el,result.text);streaming=false;busy=false;$('send').disabled=false;activity('固定查询完成 · 未调用大模型');petState('查询完成');if($('voice').checked)autoSpeak(result.text);return {accepted:true,text:result.text};}else{activeMessage=null;const result=await api.invoke('send',text);activeRun=busy?result.runId:null;return {accepted:true,runId:result.runId};}}
 catch(e){message('assistant',e.message,true);streaming=false;busy=false;$('send').disabled=false;activity('');petState('暂时遇到问题');return {accepted:false,error:e.message};}}
async function handleEvent(e){
 if(e.event==='speechPart'){chunkReceiver?.(e.payload);return;}
 if(e.event==='windowMotion'&&ready&&!photo.active&&!prefs.paused&&prefs.behaviorMode!=='off'){
  const {x,y}=e.payload;
  movedAt=lastInteraction=performance.now();
  behavior.drag.set(THREE.MathUtils.clamp(x/55,-1,1),THREE.MathUtils.clamp(-y/55,-1,1));
 }
 if(e.event==='pin')$('top').setAttribute('aria-pressed',String(e.payload.top));
 if(e.event==='visibility'){windowHidden=e.payload.hidden;lastInteraction=performance.now();if(windowHidden)behavior?.pending?.abort();}
 if(e.event==='notice')activity(e.payload.text);
 if(e.event==='engine'){streaming=busy=false;$('send').disabled=false;$('engine').value=e.payload.engine;$('messages').replaceChildren();activeMessage=null;activeRun=null;lastReply='';activity('正在切换聊天方式…');}
 if(e.event==='control'){const {id,action,value}=e.payload;try{const result=await remoteControl(action,value);await telemetry();await api.invoke('control-result',{id,result});}catch(err){await api.invoke('control-result',{id,error:err.message});}return;}
 if(e.event==='connection'){$('connection').textContent=e.payload.connected?'在线':'离线 · 重连';$('connection').dataset.state=e.payload.connected?'ok':'bad';if(!e.payload.connected){streaming=false;busy=false;activeRun=null;$('send').disabled=false;}if(e.payload.error)activity(e.payload.error);if(e.payload.connected){try{const h=await api.invoke('history');if(!$('messages').querySelector('.message'))for(const m of h.messages??[]){if(['user','assistant'].includes(m.role)){const text=extract(m);if(text){const entry=message(m.role,text);if(m.role==='assistant')addRead(entry,text);}}}}catch(err){activity(err.message);}}}
 if(e.event==='layout')document.body.classList.toggle('compact',e.payload.compact);
 if(e.event==='chat'){const p=e.payload;if(activeRun&&p.runId!==activeRun)return;const text=extract(p.message);if(p.state==='delta'){streaming=busy;activeMessage??=message('assistant');activeMessage.body.textContent=text;scroll();}
  if(['final','aborted','error'].includes(p.state)){streaming=false;if(text){activeMessage??=message('assistant');finish(activeMessage,text,p.cue);if($('voice').checked&&p.state==='final')autoSpeak(text,p.cue);}else if(p.state==='error')message('assistant',p.errorMessage??'回复失败',true);busy=false;activeRun=null;activeMessage=null;$('send').disabled=false;activity(p.state==='aborted'?'已停止':'');petState('在这里，陪着你');}}
 if(e.event==='agent'&&e.payload?.sessionKey==='agent:main:iris-desktop'&&e.payload?.stream==='tool'){toolEvents.push(e.payload.data?.name);activity('正在使用工具：'+(e.payload.data?.name??'处理中'));}
}
api.onEvent(handleEvent);
$('composer').onsubmit=e=>{e.preventDefault();submit($('input').value);};$('input').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();submit($('input').value);}};
$('connection').style.webkitAppRegion='no-drag';$('connection').style.cursor='pointer';$('connection').onclick=()=>api.invoke('reconnect').catch(e=>activity(e.message));
$('abort').onclick=async()=>{stopAudio();try{await api.invoke('abort');}catch(e){activity(e.message);}streaming=false;busy=false;$('send').disabled=false;};$('panelToggle').onclick=()=>api.invoke('panel');$('hide').onclick=()=>api.invoke('hide');$('minimize').onclick=()=>api.invoke('minimize');$('top').onclick=async()=>{const pinned=await api.invoke('top');$('top').setAttribute('aria-pressed',String(pinned));activity(pinned?'已置顶':'已取消置顶');};$('resetCamera').onclick=()=>{if(ready)portraitView(false);};
const portraitButton=document.createElement('button');
portraitButton.id='portraitView';portraitButton.className='soft';portraitButton.textContent='看近景';portraitButton.hidden=true;
portraitButton.onclick=()=>{if(ready)portraitView(portraitButton.getAttribute('aria-pressed')!=='true');};
$('resetCamera').after(portraitButton);
$('skin').onchange=()=>loadSkin($('skin').value).catch(e=>activity('换装失败：'+e.message));$('motion').onchange=()=>play(Number($('motion').value)).catch(e=>activity(e.message));$('scale').value=prefs.scale;$('scale').oninput=()=>updateSettings({scale:Number($('scale').value)}).catch(e=>activity(e.message));$('voice').checked=prefs.voice;$('voice').onchange=()=>updateSettings({voice:$('voice').checked}).catch(e=>activity(e.message));
const studioSettings=document.createElement('div');
studioSettings.className='settings';studioSettings.id='studioSettings';studioSettings.style.display='none';
studioSettings.innerHTML=`
 <label>光照<select id="lighting">
  <option value="daylight">日光</option><option value="sunset">夕照</option>
  <option value="moon">月光</option><option value="auto">跟随时间</option>
  <option value="classic">经典精修</option>
 </select></label>
 <label>发饰与衣料物理<select id="dynamics">
  <option value="natural">自然</option><option value="gentle">轻柔</option><option value="off">关闭</option>
 </select></label>
 <span id="budgetNote">均衡或原始贴图档可开启</span>`;
$('assetStatus').after(studioSettings);
const lifeSettings=document.createElement('div');
lifeSettings.className='settings';lifeSettings.style.display='none';
lifeSettings.innerHTML=`
 <label><input id="lipSync" type="checkbox">语音口型</label>
 <label><input id="emotions" type="checkbox">对话表情</label>
 <label><input id="naturalIdle" type="checkbox">自然待机</label>
 <label title="只跟随窗口内的指针"><input id="followPointer" type="checkbox">视线跟随</label>
 <select id="tryMood" aria-label="试表情"><option value="">试表情</option></select>`;
studioSettings.after(lifeSettings);
$('lipSlot').append($('lipSync').parentElement);
$('tapFeedback').parentElement.after($('naturalIdle').parentElement,$('followPointer').parentElement);
$('tryMood').hidden=true;
for(const [key,label] of Object.entries(labels)){
 const button=document.createElement('button');button.textContent=label;button.title='试表情 · '+label;
 button.onclick=()=>{$('tryMood').value=key;$('tryMood').onchange();};
 $('moods').append(button);
}
$('moods').prepend(icon('smile'));
for(const [key,label] of Object.entries(labels))$('tryMood').add(new Option(label,key));
$('tryMood').onchange=()=>{
 const mood=$('tryMood').value;$('tryMood').value='';
 if(!mood)return;
 if(!prefs.emotions||prefs.paused){activity('请启用对话表情并取消暂停动作');return;}activity('');
 expression?.express('',{mood,intensity:.94,seconds:4});
};
for(const id of ['voiceTone','behaviorMode','gestures','footLock','tapFeedback','fps','speed','volume','paused','effects','idleFps','quality','profile','selenaHD','lighting','dynamics','lipSync','emotions','naturalIdle','followPointer']){const el=$(id);el.type==='checkbox'?el.checked=prefs[id]:el.value=prefs[id];el.onchange=()=>updateSettings({[id]:el.type==='checkbox'?el.checked:['voiceTone','behaviorMode','profile','quality','lighting','dynamics'].includes(id)?el.value:Number(el.value)}).catch(e=>activity(e.message));}$('stopAudio').onclick=stopAudio;
document.addEventListener('error',({target})=>{
 if(target instanceof HTMLImageElement && !target.src.endsWith('/iris.svg'))target.src='./art/iris.svg';
},true);
decorate();syncPanel();
$('top').setAttribute('aria-pressed',String(config.settings.top??true));
$('workbench').onclick=()=>api.invoke('workbench').catch(e=>activity(e.message));
$('quickVoice').onclick=()=>$('voice').click();
$('volume').addEventListener('input',()=>{if(currentAudio)currentAudio.volume=Number($('volume').value);});
$('insertQuery').onclick=()=>changeView('queries');
$('listen').onclick=async()=>{
 if(!speechText($('sample').value))return activity('请输入试听文本');
 $('listen').disabled=true;
 try{await speak($('sample').value);await voiceState();}finally{$('listen').disabled=false;}
};
for(const button of document.querySelectorAll('[data-view],[data-go]'))button.onclick=()=>changeView(button.dataset.view??button.dataset.go);
document.addEventListener('keydown',e=>{if(e.key==='Escape')changeView('chat');});
$('greet').onclick=()=>interaction('greet');
$('queryButtons').onclick=e=>{const query=e.target.dataset.query;if(!query)return;const server=$('server').value,uid=$('uid').value.trim(),character=$('character').value.trim();let text='/pgr '+query;
 if(['帮助','账号'].includes(query)){}else if(['囚笼','战区'].includes(query))text+=' '+server;else{if(uid)text+=` ${server} ${uid}`;if(['配装','角色','涂装'].includes(query)&&character)text+=' '+character;}changeView('chat');submit(text);};
try{catalog=(await (await fetch('./assets/catalog.json')).json()).filter(e=>e.files.some(f=>f.file==='base.glb'));for(const entry of catalog)$('skin').add(new Option(entry.name,entry.id));showSkins($('looks'),catalog,id=>{if(ready&&id!==$('skin').value){$('skin').value=id;$('skin').onchange();}});
const preferred=catalog.find(e=>e.id===config.settings.skin)??catalog.find(e=>e.id==='r5sailinnamd010031')??catalog[0];$('skin').value=preferred.id;await loadSkin(preferred.id);}catch(e){petState('请检查本地模型配置');activity(e.message);api.invoke('stage',{stage:'model_error',error:e.message});console.error(e);}
if(config.selfTest)window.irisTest={
 ids:()=>catalog.map(e=>e.id),
 behaviorTest:async()=>{
  const wait=ms=>new Promise(r=>setTimeout(r,ms));
  const check=(ok,msg)=>{if(!ok)throw Error(msg+' · '+prefs.skin);};
  const rig=behavior,ik=rig.posture.supported;
  const samples=[];
  for(let i=0;i<80;i++){
   advanceFrame(.05,.05);
   if(ik)samples.push(rig.posture.maxSlip);
  }
  check(nodes.every(n=>!n||Number.isFinite(n.quaternion.lengthSq())),'nonfinite pose');
  const maxSlip=Math.max(0,...samples);
  check(maxSlip<.012,'foot error '+maxSlip);
  let zone=null;const hits=[];
  if(ik){
   const head=rig.posture.head.getWorldPosition(new THREE.Vector3());
   // The head pivot is at the base of the skull. Aim above the collar.
   head.y+=.10*head.distanceTo(rig.posture.pelvis.getWorldPosition(new THREE.Vector3()));
   zone=pick(model,camera,head.project(camera),hits);
   check(zone==='head','head pick '+zone+' '+hits.join('/'));
  }
  interaction(zone??'head');advanceFrame(.04,.04);
  check(rig.brain.state==='gesture','gesture');
  await wait(350);
  const overlay=rig.upper.layers.length;
  if(rig.upper.mask.size&&manifest.clips.some(c=>/^BoardAct020[23]|^Touch02$/.test(c.name)))check(overlay===1,'missing upper tracks');
  busy=true;advanceFrame(.05,.05);check(rig.brain.state==='thinking','interrupt');
  const chat=state=>handleEvent({event:'chat',payload:{state,message:{content:'测试'}}});
  await chat('delta');advanceFrame(.05,.05);check(rig.brain.state==='answering','stream');
  const row=activeMessage.el,voice=$('voice').checked;
  $('voice').checked=false;
  await chat('final');row.remove();$('voice').checked=voice;
  advanceFrame(.05,.05);check(!busy&&!streaming&&rig.brain.state==='settling','settle');
  const other=manifest.clips.findIndex((c,i)=>i!==idleIndex&&!c.loop&&/BoardAct|Touch/.test(c.name));
  if(other!==-1){
   await play(other);advanceFrame(.1,.1);
   check(rig.brain.state==='manual'&&!rig.upper.layers.length,'manual priority');
   activeAction.time=activeAction.getClip().duration-.01;advanceFrame(.08,.08);
   await wait(180);check(selectedIndex===idleIndex,'idle recovery');
   advanceFrame(.3,.1);check(fade.actions.size===1,'fade cleanup');
   if(expression){
    changeView('appearance');await play(other);$('photo').open=true;await wait(80);
    activeAction.time=activeAction.getClip().duration-.01;advanceFrame(.08,.08);
    await wait(60);check(selectedIndex===other&&photo.active,'photo priority');
    changeView('chat');await wait(160);
    check(selectedIndex===idleIndex&&!photo.active,'photo recovery');
   }
  }
  return {skin:prefs.skin,ik,zone,hits,maxSlip,overlay,manual:other!==-1};
 },
 exitPhoto:()=>{$('poseRemove').click();$('photoReset').click();$('photo').open=false;},
 photoTest:async()=>{
  changeView('appearance');$('photo').open=true;
  await new Promise(r=>setTimeout(r,150));
  $('aperture').value='34';$('keyAngle').value='22';$('photomood').value='joy';$('scrub').value='105';
  $('scrub').dispatchEvent(new Event('input'));
  const time=activeAction.time;
  $('poseSave').click();
  $('scrub').value='610';$('scrub').dispatchEvent(new Event('input'));
  $('poseList').value='0';await $('poseList').onchange();
  if(Math.abs(time-activeAction.time)>.02)throw Error('Pose restore failed');
  $('photoSize').value='2160';
  const out=photo.snapshot(),ctx=out.getContext('2d');
  let pixels=0,empty=0;const data=ctx.getImageData(0,0,out.width,out.height).data;
  for(let i=3;i<data.length;i+=64){if(data[i]===0)empty++;else if(data[i-1]+data[i-2]+data[i-3]>20)pixels++;}
  if(pixels<300||empty<300||Math.max(out.width,out.height)!==2160)throw Error('Invalid transparent render '+pixels+' '+empty+' '+out.height);
  $('photoSize').value='3840';
  await $('photoSave').onclick();
  if(!$('photoNote').textContent.includes('3840'))throw Error($('photoNote').textContent);
  $('photo').scrollIntoView({block:'start'});
  return {width:out.width,height:out.height,pixels,empty,studio:!!studio};
 },
 run:async()=>{const result={ready,skin:$('skin').value,clips:manifest?.clips.length,meshes:0,frames:frameCount};model?.traverse(o=>{if(o.isMesh)result.meshes++;});restoreLayers();const before=nodes.map(n=>n?.quaternion.clone());mixer?.update(.137);result.boneMoved=nodes.some((n,i)=>n?.isBone&&before[i]&&!n.quaternion.equals(before[i]));result.animationTracks=activeAction?.getClip().tracks.length;result.ok=ready&&result.meshes>0&&result.frames>0&&result.animationTracks>0&&result.boneMoved;return result;},
 loadSkin,play,submit,getState:()=>({ready,busy,frames:frameCount}),
};
