import {root} from './services.mjs';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
const skins=[{id:'r5sailinnamd019271',name:'示例 A'},{id:'r5sailinnamd019371',name:'示例 B'}];
const pet={running:true,visible:true,ready:true,skin:'r5sailinnamd019271',skins,motions:[{index:0,name:'UiStand1',duration:22.8},{index:1,name:'BoardAct0201',duration:3.2}],motion:0,
 engine:'dsh',behaviorMode:'normal',behaviorLabel:'自然待机',gestures:true,tapFeedback:true,footLockAvailable:true,footLock:true,voice:false,voiceTone:'auto',selenaHD:true,naturalIdle:true,followPointer:true,emotions:true,lipSync:true,paused:false,effects:false,volume:.7,speed:1,scale:100,profile:'companion',quality:'balanced',lighting:'daylight',dynamics:'natural',fps:30,idleFps:12,measuredFps:30,top:true,clickThrough:false,compact:false};
pet.motion=pet.motions.findIndex(m=>m.name==='UiStand1');
const info={gateway:true,qq:true,model:'deepseek/deepseek-v4-flash',route:'dsh',auto:'off',follow:{enabled:true,windowSeconds:120,maxReplies:6,cooldownSeconds:8}};
let desktopEngine='gpt';
let text='在这里编辑伊利斯的性格与表达。';
export async function handle(action,v){
 if(action==='doctor')return {rows:['Python','GPT-SoVITS','角色资源','语音服务','桌宠渲染','OpenClaw'].map(name=>({name,ok:true,note:'模拟运行正常'})),paths:{python:'Python',gpt:'GPT-SoVITS',assets:'desktop/assets'},cfg:{adaptive:true,harness:true,pgr:true}};
 if(action==='desktopEngine'){desktopEngine=v;return v;}
 if(action==='current')return {pet,voice:{ready:true,engine:desktopEngine,engines:['gpt','cosy','qwen','cosy14','qwen14','cosyFit','qwenFit'],voice:'iris-local',mode:'balanced',loaded:false},gpu:{used:3460,total:8188}};
 if(action==='status')return info;
 if(action==='startupState')return {agent:true,pet:false,app:false};
 if(action==='role')return {text,version:'test',backups:[]};
 if(action==='save'){text=v.text;return {version:'test2',backups:['1730000000000-1234abcd.md']};}
 if(action==='pet'){
  if(v.key==='skin')pet.skin=v.value;
  if(v.key==='idle')pet.behaviorLabel='自然待机';
  if(v.key==='settings')Object.assign(pet,v.value);
  return true;
 }
 throw Error('unexpected test action '+action);
}
export async function check(w){
 const js=s=>w.webContents.executeJavaScript(s),wait=ms=>new Promise(r=>setTimeout(r,ms));
 const directory=path.join(root,'verification','ui');fs.mkdirSync(directory,{recursive:true});
 async function snapshot(page,width){
  await js('document.querySelector(\'[data-page="'+page+'"]\').click()');
  await wait(400);await w.webContents.capturePage();await wait(180);
  assert.equal(await js('document.querySelector("main section:not([hidden])").id'),page);
  const overlap=await js(`Array.from(document.querySelectorAll('main section:not([hidden]),article:not(.hero),.heroText,button:not([hidden]),main')).filter(el=>el.clientWidth&&el.scrollWidth>el.clientWidth+3).map(el=>el.id||el.className||el.textContent.substring(0,10))`);
  if(page==='diag'){
   assert.ok(await js('document.querySelectorAll("#checks div").length>=6'));
   assert.equal(await js('document.querySelectorAll("#localPaths button").length'),3);
  }
  if(overlap.length)throw Error('overflow '+page+' '+JSON.stringify(overlap));
  const shot=await w.webContents.capturePage();
  fs.writeFileSync(path.join(directory,'workbench-'+page+(width===840?'-small':'')+'.png'),shot.resize({width}).toPNG());
 }
 for(const width of [1140,840]){
  if(width===840)w.setContentSize(840,570);
  for(const page of ['home','pet','audio','chat','editor','startup','diag'])await snapshot(page,width);
 }
 await js("document.querySelector('[data-page=audio]').click()");
 for(const tone of ['care','off','auto']){
  await js(`(()=>{const el=document.querySelector('#voiceTone');el.value='${tone}';el.dispatchEvent(new Event('change'))})()`);
  await wait(180);assert.equal(pet.voiceTone,tone);
 }
 for(const key of ['cosy','qwen','cosy14','qwen14','cosyFit','qwenFit','gpt']){
  await js("document.querySelector('[data-engine="+key+"]').click()");
  await wait(180);assert.equal(desktopEngine,key);
  assert.ok(await js("document.querySelector('[data-engine="+key+"]').getAttribute('aria-pressed')==='true'"));
 }
 await js("document.querySelector('[data-page=pet]').click();document.querySelector('[data-skin=r5sailinnamd019371]').click()");
 await wait(150);assert.equal(pet.skin,'r5sailinnamd019371');
 await js("document.querySelector('#behaviorMode').value='active';document.querySelector('#behaviorMode').dispatchEvent(new Event('change'))");
 await wait(180);assert.equal(pet.behaviorMode,'active');
 await js("document.querySelector('#gestures').click()");
 await wait(180);assert.equal(pet.gestures,false);
 pet.behaviorLabel='手动动作';
 await js("document.querySelector('[data-pet=idle]').click()");
 await wait(180);assert.equal(pet.behaviorLabel,'自然待机');
 await js("document.querySelector('#paused').click()");await wait(150);assert.equal(pet.paused,true);
 await js("document.querySelector('#files button').click()");await wait(150);
 await js("document.querySelector('#draft').value='test'; document.querySelector('[data-do=save]').click()");await wait(150);
 assert.equal(text,'test');
 console.log('Verified all seven pages, both sizes, skin switching, interaction mode, gestures, idle, seven desktop speech engines, pause and draft saving.');
}
