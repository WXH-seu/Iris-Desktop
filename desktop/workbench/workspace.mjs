import {fillToneMenu,toneHint} from '../delivery.mjs';
import {decorate,icon,showSkins,highlight,motionList} from '../ui-kit.mjs';

const $=id=>document.getElementById(id),all=s=>[...document.querySelectorAll(s)];
const call=window.desk.call;
fillToneMenu($('voiceTone'));
let pet={},voice={},info={},activePage='home',modelTest=null,toastTimer;
let draft='',version='',role='',pendingFollow=false,refreshId=0,slowId=0;
const busy=new Set(),editing=new Set();
const time=()=>new Date().toLocaleTimeString('zh-CN',{hour12:false});
const clean=e=>e.message.replace(/^Error invoking remote method 'workbench': (?:\w*Error: )?/,'');
function log(text){
 const li=document.createElement('li');li.textContent=time()+'　'+text;$('log').prepend(li);
 if($('log').childElementCount>80)$('log').lastChild.remove();
}
function notify(text,bad=false){
 log(text);clearTimeout(toastTimer);
 const t=$('toast');t.hidden=false;t.className=bad?'bad':'';t.textContent=text;
 toastTimer=setTimeout(()=>t.hidden=true,bad?5500:2600);
}
function run(fn){return async e=>{
 const button=e?.currentTarget;
 if(button&&busy.has(button))return;
 if(button){busy.add(button);button.setAttribute('aria-busy','true');}
 try{await fn(e);}catch(err){notify(clean(err),true);await current().catch(()=>{});}
 finally{if(button){busy.delete(button);button.removeAttribute('aria-busy');}}
};}
function page(id){
 activePage=id;const btn=document.querySelector('[data-page="'+id+'"]');
 $('title').textContent=btn.textContent;
 for(const el of all('main>section'))el.hidden=el.id!==id;
 for(const el of all('[data-page]'))el.setAttribute('aria-pressed',String(btn===el));
 document.querySelector('main').scrollTop=0;
 if(id==='diag')run(doctor)();
 if(id==='startup')run(readStartup)();
}
function setTag(id,text,ok){
 const tag=$(id);tag.textContent=text;tag.dataset.state=ok===true?'ok':ok===false?'bad':'unknown';
}
function setMode(id,mode){
 for(const button of $(id).children){
  button.setAttribute('aria-pressed',String(button.dataset.value===mode));button.disabled=!mode;
 }
}
function paintRange(input){
 const key=input.id;
 $(key+'Out').textContent=key==='volume'?Math.round(input.value*100)+'%':input.value+({scale:'%',speed:'×',seconds:' 秒'}[key]??'');
}
function check(el,v){
 if(busy.has(el)||editing.has(el))return;
 el.disabled=v==null;
 if(v==null)return;
 if(el.type==='checkbox')el.checked=!!v;
 else if(document.activeElement!==el||el.type==='range')el.value=String(v);
 if(el.type==='range')paintRange(el);
}
let skinKey,portraitKey;
const engines={gpt:'GPT-SoVITS',cosy:'CosyVoice 3',qwen:'Qwen3-TTS',cosy14:'希声 · CosyVoice',qwen14:'希声 · Qwen',cosyFit:'声学补训 · Cosy',qwenFit:'声学补训 · Qwen'};
let switching=false;
function paintEngines(){
 const old=voice.ready&&!Array.isArray(voice.engines);
 const inUse=['loading','synthesizing'].includes(voice.state);
 for(const b of all('[data-engine]')){
  const key=b.dataset.engine;
  const missing=voice.ready&&!old&&!voice.engines.includes(key);
  b.setAttribute('aria-pressed',key===voice.engine);
  b.disabled=switching||inUse||missing||old;
  b.title=missing?'未安装或模型文件不完整':inUse?'请等当前语音任务结束':'选择 '+engines[key];
 }
 const note=$('engineNote');
 note.dataset.warn=!!(old||voice.fallback);
 note.textContent=switching?'正在切换引擎…':old?'检测到旧版服务，请先重启语音服务。':
  !voice.ready?'选择引擎会启动本机语音服务。QQ 继续用 GPT-SoVITS。':
  voice.fallback?'上次桌宠合成'+({timeout:'超时',speed:'使用了非默认语速',unavailable:'未能使用所选模型'}[voice.fallback]??'遇到错误')+'，已尝试用 GPT-SoVITS 朗读。':
  '切换仅影响桌宠，QQ 继续用 GPT-SoVITS。首次使用可先预热模型。';
}
function paintPet(data){
 pet=data.pet;voice=data.voice;
 const online=!!pet.running,active=online&&pet.ready,skins=pet.skins??[];
 const name=skins.find(s=>s.id===pet.skin)?.name;
 const portrait=pet.skin||'r5sailinnamd019271';
 if(portraitKey!==portrait){
  portraitKey=portrait;
  $('miniAvatar').src=$('heroAvatar').src='../art/'+portrait+'.webp';
 }
 const state=active?(pet.visible?'桌宠已显示':'已收至托盘'):online?'正在准备':'桌宠未启动';
 $('miniTitle').textContent=name??'赛琳娜 · 希声';$('miniState').textContent=state;
 $('heroName').textContent=name?'希声 · '+name:'赛琳娜 · 希声';
 $('heroNote').textContent=active?state+'　/　'+(pet.motions?.length??0)+' 段动作':state;
 const open=document.querySelector('.hero [data-do=openPet]');
 open.replaceChildren(icon(online?'eye':'play'),online?'显示桌宠':'启动桌宠');
 setTag('petStatus',state,active||null);
 setTag('behaviorStatus',active?(pet.behaviorLabel??'自然待机'):'等待桌宠',active||null);
 setTag('voiceStatus',voice.ready?'在线':'离线',voice.ready);
 setTag('audioStatus',!voice.ready?'服务离线':voice.loaded?'模型已加载':'服务在线',voice.ready);
 $('audioInfo').textContent=!voice.ready?'可手动启动，桌宠朗读时也会按需启动':voice.state==='synthesizing'?'正在合成':voice.loaded?'已加载到内存':'待命 · 首次合成时加载模型';
 paintEngines();
 $('voiceName').textContent=(engines[voice.loadedEngine??voice.engine]??'GPT-SoVITS')+(voice.voice?'  /  '+voice.voice:'');
 if(voice.ready&&voice.state==='loading')$('audioInfo').textContent='正在加载模型…';
 check($('voicePolicy'),voice.mode);
 const g=data.gpu,valid=g?.total>0&&Number.isFinite(g.used);
 const pct=valid?Math.round(g.used/g.total*100):null;
 $('meter').style.setProperty('--percent',(pct??0)+'%');
 $('pct').textContent=valid?pct+'%':'—';
 $('gpuValue').textContent=valid?(g.used/1024).toFixed(1)+' / '+(g.total/1024).toFixed(1)+' GB':'暂无显存读数';
 $('fpsText').textContent=active?'桌宠 '+(pet.measuredFps??0)+' FPS':state;
 $('metrics').textContent=pet.chatMetrics?.seconds!=null?'最近回复 '+Number(pet.chatMetrics.seconds).toFixed(1)+' 秒':state;
 for(const btn of all('[data-pet]'))btn.disabled=!online||(btn.dataset.pet==='idle'&&pet.behaviorState==='photo')||(!active&&['motion','idle','skin','greet','resetCamera'].includes(btn.dataset.pet));
 for(const btn of all('[data-do=petStart]'))btn.disabled=online;
 for(const el of all('[data-active]'))el.disabled=!active;
 for(const el of all('[data-setting]')){
  const k=el.dataset.setting;check(el,active?pet[k]:null);
  if(['gestures','tapFeedback','footLock'].includes(k)&&pet.behaviorMode==='off')el.disabled=true;
  if(k==='footLock'&&(!pet.footLockAvailable||!pet.naturalIdle))el.disabled=true;
  if(['lighting','dynamics'].includes(k)&&(!pet.selenaHD||pet.quality==='low'||!special()))el.disabled=true;
 }
 $('toneHint').textContent=!active?'启动桌宠后可调整语气':!pet.voiceTone?'请重启桌宠更新语气选项':toneHint($('voiceTone').value);
 for(const el of all('[data-window]'))check(el,online?(el.id==='panel'?!pet.compact:pet[el.id]):null);
 setMode('petMode',online?pet.engine:null);
 $('life').hidden=!special();
 $('lipSync').parentElement.hidden=!special();
 const next=skins.map(s=>s.id).join(',')+':'+pet.skin+':'+(pet.motions?.length??0);
 if(skinKey!==next){
  skinKey=next;
  showSkins($('looks'),skins,id=>run(()=>petCall('skin',id))(),'../art/');
  highlight($('looks'),pet.skin);
  motionList($('motion'),pet.motions??[]);
  if(online)$('motion').value=String(pet.motion);
 }
 for(const btn of $('looks').children)btn.disabled=!active;
 $('looks').hidden=!skins.length;
}
function special(){return /^r5sailinnamd019[23]71$/.test(pet.skin);}
async function current(){
 const id=++refreshId;
 const data=await call('current');
 if(id===refreshId)paintPet(data);
}
async function services(){
 const id=++slowId;
 const data=await call('status');if(id!==slowId)return;
 info=data;
 setTag('gatewayStatus',info.gateway?'在线':info.gateway===false?'离线':'未知',info.gateway);
 setTag('qqStatus',info.qq==null?'未确认':info.qq?'已连接':'未连接',info.qq);
 setTag('modelStatus',modelTest==null?'未测试':modelTest?'可用':'异常',modelTest);
 setTag('agentPill',info.gateway?'网关运行中':'网关未就绪',info.gateway);
 $('modelName').textContent=info.model;
 document.querySelector('[data-do=start]').disabled=info.gateway===true;
 document.querySelector('[data-do=stop]').disabled=info.gateway===false;
 $('checked').textContent=time()+' 已检查';
 setMode('qqMode',info.route);
 for(const id of ['qqAuto','qqVoice'])check($(id),info.auto==null?null:info.auto!=='off');
 if(!pendingFollow){
  check($('follow'),info.follow?.enabled);check($('seconds'),info.follow?.windowSeconds);

  document.querySelector('[data-do=applyFollow]').disabled=!info.follow;
 }
 $('limits').textContent=info.follow?'同一群成员最多连续回复 '+info.follow.maxReplies+' 次，间隔至少 '+info.follow.cooldownSeconds+' 秒。':'无法读取群聊设置';
}
async function refresh(){await Promise.all([current(),services()]);}
async function petCall(key,value){
 const result=await call('pet',{key,value});
 if(key==='query')$('result').textContent=result?.text??'结果已显示在桌宠';
 if(key==='speak'&&!result?.played)throw Error('试听未开始，请查看桌宠语音提示');
 if(key==='diagnostics')notify(result.text);
 else if(key==='quit'){notify('桌宠正在退出');setTimeout(()=>run(current)(),600);}
 else if(key==='chat')notify('已提交，请在桌宠中查看回复');
 else if(key!=='query')notify('桌宠操作已执行');
 await current();
}
async function readStartup(){
 const state=await call('startupState');
 for(const el of all('[data-boot]')){
  const v=state[el.dataset.boot];el.disabled=v==null;el.checked=v===true;
  el.parentNode.firstChild.textContent=v==null?'未确认':v?'已开启':'已关闭';
 }
}
const dirty=()=>role&&$('draft').value!==draft;
function versions(list){
 $('versions').replaceChildren(...list.map(n=>new Option(new Date(Number(n.split('-')[0])).toLocaleString('zh-CN'),n)));
 if(!list.length)$('versions').add(new Option('暂无备份',''));
 document.querySelector('[data-do=preview]').disabled=!list.length;
}
async function loadRole(name){
 if(dirty()&&!confirm('放弃当前未保存的草稿？'))return;
 const result=await call('role',{name});
 role=name;version=result.version;draft=result.text;
 $('draft').disabled=false;$('draft').value=draft;versions(result.backups);$('editNote').textContent=result.exists===false?'新建 '+name+' · 保存时创建文件':'已载入 '+name;
 for(const btn of $('files').children)btn.setAttribute('aria-pressed',String(btn.dataset.name===name));
}
async function doctor(){
 const {rows,paths,cfg,copies=[]}=await call('doctor');
 $('historyCopies').replaceChildren(new Option('选择备份',''),...copies.map(f=>new Option(new Date(Number(f.slice(0,13))).toLocaleString(),f)));
 rows.push({name:'麦克风',ok:null,note:'检测中…'});
 $('checks').replaceChildren(...rows.map(({name,note,ok})=>{
  const div=document.createElement('div'),title=document.createElement('strong'),text=document.createElement('small');
  title.textContent=name;text.textContent=note;div.dataset.state=ok;div.append(title,text);return div;
 }));
 const mic=$('checks').lastElementChild;
 Promise.race([navigator.mediaDevices?.enumerateDevices(),new Promise(resolve=>setTimeout(resolve,2500))])
  .catch(()=>null).then(devices=>{
   const found=devices?.some(d=>d.kind==='audioinput');
   mic.dataset.state=found??'unknown';mic.lastElementChild.textContent=found?'发现输入设备 · 未录音':'未发现或未授权';
  });
 $('localPaths').replaceChildren(...Object.entries({python:'Python',gpt:'GPT-SoVITS',assets:'角色目录'}).map(([key,name])=>{
  const b=document.createElement('button'),span=document.createElement('span');
  span.textContent=span.title=paths[key];b.append(name,span,'选择');
  b.onclick=run(async()=>{if(await call('choose',key)){await doctor();notify('已保存本机路径');}});return b;
 }));
 const keys=['adaptive','pgr','harness'];
 for(const k of keys){
  $(k).checked=cfg[k];$(k).onchange=run(async()=>{
   try{await call('options',Object.fromEntries(keys.map(id=>[id,$(id).checked])));notify('已保存，重启桌宠后生效');}
   finally{await doctor();}
  });
 }
}
async function action(key){
 if(key==='restoreConfig'){
  if(confirm('恢复上一次保存的开关和本机路径？')){await call(key);await doctor();notify('已恢复，请重启桌宠');}return;
 }
 if(key==='doctor')return doctor();
 if(key==='historyCopy'){await call(key);await doctor();notify('已备份 DSH 桌面聊天记录');return;}
 if(key==='historyRestore'){
  const name=$('historyCopies').value;
  if(name&&confirm('恢复选中的桌面聊天列表？当前记录会先备份。')){
   await call(key,name);await doctor();notify('桌面聊天列表已恢复');
  }return;
 }
 if(key==='memoryCheck')return notify(await call('memoryCheck'));
 if(['importOptions','exportOptions'].includes(key)){
  if(await call('transfer',key==='importOptions'?'import':'export')){await doctor();notify('选项已更新');}return;
 }
 if(['config','workspace','logs','reports','models'].includes(key))return call('directory',key);
 if(key==='quit'){if(!dirty()||confirm('放弃草稿并退出工作台？'))await call('quit');return;}
 if(key==='refresh'){await refresh();if(activePage==='diag')await doctor();if(activePage==='startup')await readStartup();notify('已刷新本机状态');return;}
 if(key==='voiceDetail'){page('audio');return;}
 if(key==='qqDetail'){page('chat');return;}
 if(key==='gatewayDetail'){page('diag');await action('refresh');return;}
 if(key==='modelDetail'||key==='probe'){
  if(!confirm('现在发起一次模型连接检测？这可能产生模型费用。'))return;
  modelTest=await call('probe');await services();notify(modelTest?'模型连接正常':'模型未通过检测',!modelTest);return;
 }
 if(key==='start'||key==='restart'||key==='stop'){
  if(!confirm(({start:'启动',restart:'重启',stop:'停止'})[key]+'本机 OpenClaw 网关？此操作会影响 QQ 及关联会话。'))return;
  await call('gateway',key);await services();notify('已执行，请查看网关状态');return;
 }
 if(key==='save'){
  if(!dirty())return notify('没有待保存的修改');
  const text=$('draft').value;
  if(version==='absent'&&!confirm('在当前角色目录创建 '+role+'？'))return;
  const name=role;
  const data=await call('save',{name,version,text});if(role!==name)return;draft=text;version=data.version;versions(data.backups);$('editNote').textContent=role+' · 已保存';notify('角色文件已保存');return;
 }
 if(key==='preview'){
  if(dirty()&&!confirm('用备份替换当前草稿？'))return;
  $('draft').value=(await call('preview',{name:role,backup:$('versions').value})).text;
  $('editNote').textContent='备份已载入草稿，保存后生效';return;
 }
 if(key==='applyFollow'){
  await call('follow',{enabled:$('follow').checked,windowSeconds:Number($('seconds').value)});
  pendingFollow=false;await services();notify('群聊设置已保存');return;
 }
 if(key==='export'){const name=await call('export');notify('已导出到 '+name);return;}
 if(key==='openPet'&&pet.running)return petCall('show');
 if(['openPet','petStart','warmup','unload','voiceStart'].includes(key)){
  await call(key==='openPet'?'petStart':key);notify(['openPet','petStart'].includes(key)?'已请求启动桌宠':'语音操作完成');await current();
 }
}
document.addEventListener('error',({target})=>{
 if(target instanceof HTMLImageElement && !target.src.endsWith('/iris.svg'))target.src='../art/iris.svg';
},true);
decorate();versions([]);
for(const el of all('[data-page],[data-go]'))el.onclick=()=>page(el.dataset.page??el.dataset.go);
for(const el of all('[data-do]'))el.onclick=run(()=>action(el.dataset.do));
for(const el of all('[data-pet]'))el.onclick=run(async()=>{
 const key=el.dataset.pet;
 if(key==='quit'&&!confirm('退出桌宠？未发送的文字会丢失。'))return;
 await petCall(key,({motion:Number($('motion').value),chat:$('talk').value,query:$('query').value,speak:$('speech').value})[key]);
});
for(const el of all('[data-setting],[data-window]'))el.onchange=run(async()=>{
 const value=el.type==='checkbox'?el.checked:el.type==='range'?Number(el.value):el.value;
 try{
  if(el.dataset.window)await petCall(el.id,value);
  else await petCall('settings',{[el.dataset.setting]:value});
 }finally{editing.delete(el);setTimeout(()=>run(current)(),50);}
});
for(const el of all('[type=range]'))el.oninput=()=>{paintRange(el);if(el.id==='seconds')pendingFollow=true;else editing.add(el);};
for(const el of all('[data-boot]'))el.onchange=run(async()=>{
 try{await call('startup',{key:el.dataset.boot,enabled:el.checked});notify('已更新登录启动项');}finally{await readStartup();}
});
for(const id of ['qqVoice','qqAuto'])$(id).onchange=run(async()=>{
 try{await call('auto',$(id).checked);notify('QQ 语音偏好已保存');}finally{setTimeout(()=>run(services)(),50);}
});
for(const button of all('[data-engine]'))button.onclick=run(async()=>{
 if(switching)return;
 switching=true;paintEngines();
 try{
  const name=await call('desktopEngine',button.dataset.engine);
  await current();notify('桌宠语音已切换至 '+engines[name]);
 }finally{switching=false;paintEngines();}
});
$('voicePolicy').onchange=run(async()=>{await call('policy',$('voicePolicy').value);notify('语音模式已保存');});
$('follow').onchange=()=>pendingFollow=true;
$('draft').oninput=()=>$('editNote').textContent=role+(dirty()?' · 未保存':'');
for(const btn of all('.seg button'))btn.onclick=run(async()=>{
 if(btn.getAttribute('aria-pressed')==='true')return;
 if(btn.parentNode.id==='qqMode'){await call('route',btn.dataset.value);await services();notify('QQ 默认模式已更新');}
 else await petCall('engine',btn.dataset.value);
});
for(const [name,label] of Object.entries({'SOUL.md':'性格与表达','IDENTITY.md':'身份设定','CHARACTER_CANON.md':'角色背景','USER.md':'用户偏好'})){
 const b=document.createElement('button');b.textContent=label;b.dataset.name=name;b.onclick=run(()=>loadRole(name));$('files').append(b);
}
for(const q of ['玩家','角色','配装','涂装','囚笼','战区','排名 囚笼','排名 战区','绑定','账号','帮助']){
 const b=document.createElement('button');b.textContent=q;b.onclick=()=>{$('query').value='/pgr '+q+(['账号','帮助'].includes(q)?'':' cn ');$('query').focus();};$('presets').append(b);
}
window.desk.onPage(key=>key==='chat'?page('chat'):run(()=>action(key))());
document.addEventListener('keydown',e=>{if(e.ctrlKey&&e.key==='q')run(()=>action('quit'))();});
page('home');run(async()=>{await refresh();log('已检查网关、桌宠与语音服务');})();
setInterval(()=>{if(!document.hidden)run(current)();},3000);
setInterval(()=>{if(!document.hidden)run(services)();},30000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)run(refresh)();});
