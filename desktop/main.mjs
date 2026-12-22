import {settings as localSettings,resolvePaths,resourcePath} from '../core/environment.mjs';
import {dialog,app,BrowserWindow,ipcMain,Menu,Tray,nativeImage,globalShortcut,screen,protocol,net} from 'electron';
import fs from 'node:fs';import path from 'node:path';import {fileURLToPath,pathToFileURL} from 'node:url';
import {spawn} from 'node:child_process';
import {speechUnits} from './pronunciation.mjs';
import {IrisBackend} from './backend.mjs';
import {createControlServer,validateSettings} from './control-server.mjs';
import {randomUUID} from 'node:crypto';
import os from 'node:os';
import {ResourceMonitor,beijingTime} from './resources.mjs';
const root=path.resolve(fileURLToPath(new URL('.',import.meta.url)));const selfTest=process.argv.includes('--self-test');
protocol.registerSchemesAsPrivileged([{scheme:'iris',privileges:{standard:true,secure:true,supportFetchAPI:true,corsEnabled:true}}]);
if(!app.requestSingleInstanceLock())app.exit(0);
let win,tray,settings={},backend,compact=false,clickThrough=false,quitting=false,controlServer,rendererState={ready:false};const pendingControls=new Map();
const startup={page:'starting',model:'waiting',gateway:'connecting',error:null};
fs.mkdirSync(path.join(root,'../logs'),{recursive:true});
const monitor=new ResourceMonitor(path.join(root,'../logs/desktop-resources.jsonl'),()=>app.isReady()?app.getAppMetrics().filter(m=>m.type==='GPU').map(m=>m.pid):[]);
let voicePoll;
const settingsPath=()=>path.join(app.getPath('userData'),'iris-settings.json');
const save=()=>{if(win&&!win.isDestroyed()){settings.bounds=win.getBounds();settings.compact=compact;settings.top=win.isAlwaysOnTop();fs.writeFileSync(settingsPath(),JSON.stringify(settings,null,2));}};
const emit=e=>{if(e.event==='connection'){startup.gateway=e.payload.connected?'connected':'reconnecting';if(e.payload.connected)startup.error=null;else if(e.payload.error)startup.error=e.payload.error;monitor.sample(e.payload.connected?'gateway_connected':'gateway_disconnected');}if(win&&!win.isDestroyed())win.webContents.send('iris-event',e);};
function show(){clickThrough=false;win.setIgnoreMouseEvents(false);win.show();win.focus();}
function menu(){return Menu.buildFromTemplate([{label:'显示 Iris / 恢复交互',click:show},{label:'展开/收起聊天',click:togglePanel},{label:'鼠标穿透（Ctrl+Shift+I 恢复）',type:'checkbox',checked:clickThrough,click:()=>{clickThrough=!clickThrough;win.setIgnoreMouseEvents(clickThrough,{forward:true});}},{label:'始终置顶',type:'checkbox',checked:win.isAlwaysOnTop(),click:()=>control('top',!win.isAlwaysOnTop()).catch(e=>emit({event:'notice',payload:{text:e.message}}))},{label:'隐藏到托盘',click:()=>win.hide()},{type:'separator'},{label:'退出 Iris 桌宠',click:()=>{quitting=true;app.quit();}}]);}
function togglePanel(){compact=!compact;win.setSize(compact?360:940,win.getBounds().height);emit({event:'layout',payload:{compact}});save();}
function state(){return {service:'iris-desktop-control',version:'0.7.0',running:true,engine:backend.engine,chatMetrics:backend.lastMetrics,connected:backend.connected,visible:win.isVisible(),compact,top:win.isAlwaysOnTop(),clickThrough,settings,voiceService:backend.voiceState,resources:monitor.summary(),startupStatus:startup,...rendererState};}
async function control(action,value){
 switch(action){
  case 'show':show();return true;
  case 'hide':win.hide();return true;
  case 'minimize':win.minimize();return true;
  case 'panel':if(typeof value!=='boolean')throw Error('聊天面板需要开关值');if(compact===value)togglePanel();return !compact;
  case 'top':if(typeof value!=='boolean')throw Error('置顶需要开关值');win.setAlwaysOnTop(value,'screen-saver');await new Promise(r=>setTimeout(r,80));if(win.isAlwaysOnTop()!==value)throw Error('系统未能切换置顶状态，请显示窗口后重试');emit('pin',{top:value});save();return value;
  case 'clickThrough':if(typeof value!=='boolean')throw Error('鼠标穿透需要开关值');clickThrough=value;win.setIgnoreMouseEvents(value,{forward:true});return value;
  case 'resetPosition':{const a=screen.getPrimaryDisplay().workArea;win.setPosition(a.x+Math.max(0,a.width-win.getBounds().width-20),a.y+20);show();return true;}
  case 'reconnect':return backend.connect();
  case 'engine':{const result=await backend.switchEngine(value);settings.engine=backend.engine;save();return result;}
  case 'retryModel':return control('skin',rendererState.skin??settings.skin??'r5sailinnamd010031');
  case 'voicePolicy':{if(!['fast','balanced','eco'].includes(value))throw Error('资源模式无效');await backend.voiceControl('policy',{mode:value});return backend.refreshVoiceState();}
  case 'voiceWarmup':await backend.voiceControl('warmup');return backend.refreshVoiceState();
  case 'voiceUnload':await backend.voiceControl('unload');return backend.refreshVoiceState();
  case 'diagnostics':{await backend.refreshVoiceState();const report={at:beijingTime(),version:'0.7.0',engine:backend.engine,startup:{page:startup.page,model:startup.model,gateway:startup.gateway,hasError:!!startup.error},resources:monitor.summary(),voice:{ready:backend.voiceState.ready,loaded:backend.voiceState.loaded},renderer:{ready:rendererState.ready,skin:rendererState.skin,measuredFps:rendererState.measuredFps,textureEstimateMiB:rendererState.textureEstimateMiB,effectiveFps:rendererState.effectiveFps,quality:rendererState.quality}};const dir=path.join(root,'diagnostics');fs.mkdirSync(dir,{recursive:true});const file=path.join(dir,'resources-'+Date.now()+'.json');fs.writeFileSync(file,JSON.stringify(report,null,2));return {text:'诊断已导出：'+file,path:file};}
  case 'quit':setTimeout(()=>{quitting=true;app.quit();},150);return true;
 }
 if(!['settings','skin','motion','idle','resetCamera','greet','speak','stopAudio','query','chat','abort'].includes(action))throw Error('不支持的桌宠操作');
 if(!rendererState.ready&&['motion','idle','greet','resetCamera'].includes(action))throw Error('形象正在准备，请稍后重试');
 if(action==='settings')value=validateSettings(value);
 if(['query','chat','speak'].includes(action)&&(typeof value!=='string'||!value.trim()||value.length>10000))throw Error('文字长度须为 1～10000 字');
 if(action==='query'&&!/^\/pgr(?:\s|$)/i.test(value))throw Error('快捷查询需要 /pgr 指令');
 const id=randomUUID();return new Promise((resolve,reject)=>{const timer=setTimeout(()=>{pendingControls.delete(id);reject(Error('桌宠操作超时，请刷新状态确认'));},action==='speak'?125000:30000);pendingControls.set(id,{resolve,reject,timer});emit({event:'control',payload:{id,action,value}});});
}
app.on('second-instance',()=>win&&show());
app.whenReady().then(async()=>{
 try{settings=JSON.parse(fs.readFileSync(settingsPath(),'utf8'));}catch{}
 let environment;
 try{environment=localSettings();}catch{environment={adaptive:true,harness:false};}
 const {assets:assetFolder,gpt}=resolvePaths(environment);
 process.env.IRIS_GPT_SOVITS_ROOT=gpt;
 protocol.handle('iris',request=>{const url=new URL(request.url);const target=path.resolve(root,'.'+decodeURIComponent(url.pathname));if(url.hostname!=='app'||!target.startsWith(root+path.sep))return new Response('Forbidden',{status:403});if(url.pathname.startsWith('/assets/')){
  const file=resourcePath(assetFolder,decodeURIComponent(url.pathname.slice(8)));
  return file?net.fetch(pathToFileURL(file).href):new Response('Missing asset',{status:404});
 }
 return net.fetch(pathToFileURL(target).href);});
 const area=screen.getPrimaryDisplay().workArea;const remembered=settings.bounds;let x=remembered?.x??Math.max(area.x,area.x+area.width-960),y=remembered?.y??area.y+20;
 if(!screen.getAllDisplays().some(d=>x<d.workArea.x+d.workArea.width&&x+200>d.workArea.x&&y<d.workArea.y+d.workArea.height&&y+100>d.workArea.y)){x=area.x+20;y=area.y+20;}
 compact=settings.compact??false;
 win=new BrowserWindow({x,y,width:compact?360:940,height:Math.min(remembered?.height??760,area.height),minWidth:340,minHeight:460,frame:false,transparent:true,backgroundColor:'#00000000',alwaysOnTop:settings.top??true,show:false,webPreferences:{preload:path.join(root,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true,backgroundThrottling:true}});
 win.webContents.setWindowOpenHandler(()=>({action:'deny'}));win.webContents.on('will-navigate',(event,url)=>{if(!url.startsWith('iris://app/'))event.preventDefault();});win.on('close',e=>{if(!quitting&&!selfTest){e.preventDefault();save();win.hide();}});let lastPosition=win.getPosition(),lastMove=0;
 win.on('move',()=>{
  const now=Date.now();
  if(now-lastMove<32)return;
  const pos=win.getPosition();
  if(now-lastMove<220)emit({event:'windowMotion',payload:{x:pos[0]-lastPosition[0],y:pos[1]-lastPosition[1]}});
  lastPosition=pos;lastMove=now;
 });
 win.on('moved',save);win.on('resize',save);
 // NativeImage does not accept SVG on every Windows build; use a small generated bitmap.
 const bitmap=Buffer.alloc(32*32*4);for(let i=0;i<bitmap.length;i+=4){bitmap[i]=165;bitmap[i+1]=118;bitmap[i+2]=203;bitmap[i+3]=255;}
 tray=new Tray(nativeImage.createFromBitmap(bitmap,{width:32,height:32}));tray.setToolTip('Iris · 伊利斯');tray.on('click',show);tray.on('right-click',()=>tray.popUpContextMenu(menu()));
 globalShortcut.register('Control+Shift+I',show);win.webContents.on('context-menu',()=>menu().popup({window:win}));
 backend=new IrisBackend(emit,{engine:environment.harness?(settings.engine??'dsh'):'openclaw'});
 ipcMain.handle('iris',async(event,action,arg)=>{
  if(win.isDestroyed())return;
  if(event.sender!==win.webContents)throw Error('未知窗口');
  switch(action){
   case 'stage':startup.model=arg.stage;if(arg.error)startup.error=arg.error;monitor.sample(arg.stage,{skin:arg.skin,error:arg.error});return true;
   case 'savePhoto':{
    if(!(arg instanceof ArrayBuffer)||arg.byteLength<24||arg.byteLength>48*1024**2)throw Error('图片大小无效');
    const png=Buffer.from(arg);
    if(png.subarray(0,8).toString('hex')!=='89504e470d0a1a0a')throw Error('图片格式无效');
    if(selfTest&&process.argv.includes('--photo-test')){
     const skin=rendererState.skin;
     if(!/^r5sailinnamd01(9271|9371)$/.test(skin))throw Error('需切换精修形象');
     const file=path.join(root,'verification',skin+'-studio.png');
     await fs.promises.writeFile(file,png);
     return true;
    }
    const result=await dialog.showSaveDialog(win,{title:'保存摄影作品',filters:[{name:'PNG',extensions:['png']}],defaultPath:path.join(app.getPath('pictures'),'Iris-'+Date.now()+'.png')});
    if(result.canceled)return false;
    if(!/\.png$/i.test(result.filePath))throw Error('请选择 PNG 文件名');
    await fs.promises.writeFile(result.filePath,png);return true;
   }
   case 'budget':{
    const gpu=monitor.latest.devices?.[0];
    return {free:gpu?.freeMiB,busyGpu:gpu?.utilizationPercent,loading:backend.voiceState?.lifecycle?.state==='loading'};
   }
   case 'config':return {adaptive:environment.adaptive,settings,compact,selfTest,connected:backend.connected,engine:backend.engine};
   case 'telemetry':rendererState=arg;return true;
   case 'control':return control(arg?.action,arg?.value);
   case 'control-result':{const pending=pendingControls.get(arg?.id);if(pending){clearTimeout(pending.timer);pendingControls.delete(arg.id);arg.error?pending.reject(Error(arg.error)):pending.resolve(arg.result);}return true;}
   case 'reconnect':return backend.connect();
   case 'history':return backend.history();
   case 'send':return backend.send(arg);
   case 'abort':return backend.abort();
   case 'pgr':return backend.pgr(arg);
   case 'workbench':return new Promise((resolve,reject)=>{
    const child=spawn(process.execPath,[path.join(root,'workbench')],{cwd:root,detached:true,windowsHide:true,stdio:'ignore'});
    child.once('error',reject);child.once('spawn',()=>{child.unref();resolve(true);});
   });
   case 'voiceStatus':{const {ready,loaded,desktop_engine,loaded_engine,fallback}=await backend.refreshVoiceState();return {ready,loaded,desktop_engine,loaded_engine,fallback};}
   case 'speechUnits':return speechUnits(arg);
   case 'speak':return (await backend.speak(arg)).toString('base64');
   case 'speakStream':{
    const {text,generation}=arg;
    if(!Number.isSafeInteger(generation))throw Error('无效的朗读编号');
    const audio=await backend.speak(text,wav=>emit({event:'speechPart',payload:{generation,wav}}));
    return audio?.toString('base64')??null;
   }
   case 'stopSpeech':await backend.stopSpeech();return true;
   case 'settings':Object.assign(settings,validateSettings(arg));save();return true;
   case 'panel':togglePanel();return compact;
   case 'hide':win.hide();return true;
   case 'minimize':win.minimize();return true;
   case 'top':return control('top',!win.isAlwaysOnTop());
   default:throw Error('不支持的操作');
  }
 });
 monitor.start();
 win.on('show',()=>emit({event:'visibility',payload:{hidden:false}}));win.on('hide',()=>emit({event:'visibility',payload:{hidden:true}}));win.on('minimize',()=>emit({event:'visibility',payload:{hidden:true}}));win.on('restore',()=>emit({event:'visibility',payload:{hidden:false}}));
 win.webContents.on('render-process-gone',(_,details)=>{startup.error='显示进程退出：'+details.reason;monitor.log('renderer_failed',{reason:details.reason});});
 await win.loadURL('iris://app/index.html');startup.page='ready';monitor.sample('page_loaded');win.show();if(!selfTest)backend.connect().catch(e=>emit({event:'connection',payload:{connected:false,error:e.code==='ENOENT'?'未配置聊天服务，仍可查看角色。':e.message}}));
 backend.refreshVoiceState();voicePoll=setInterval(()=>backend.refreshVoiceState(),5000);voicePoll.unref();
 controlServer=await createControlServer({directory:path.join(os.homedir(),'.openclaw/state/iris-desktop'),getState:state,execute:control});
 if(selfTest){
  try{
   await new Promise(r=>setTimeout(r,3500));fs.mkdirSync(path.join(root,'verification'),{recursive:true});const ids=await win.webContents.executeJavaScript('window.irisTest.ids()');const variants=[];
   const behaviors=[];
   for(const id of ids){await win.webContents.executeJavaScript(`window.irisTest.loadSkin(${JSON.stringify(id)})`);await new Promise(r=>setTimeout(r,180));const result=await win.webContents.executeJavaScript('window.irisTest.run()');variants.push(result);
    if(process.argv.includes('--behavior-test')){
     const value=await win.webContents.executeJavaScript('window.irisTest.behaviorTest()');
     behaviors.push(value);console.log('BEHAVIOR',JSON.stringify(value));
     if(id.endsWith('9271')){
      await win.webContents.executeJavaScript("document.querySelector('[data-view=appearance]').click();document.querySelector('.behavior').scrollIntoView({block:'center'})");
      await new Promise(r=>setTimeout(r,400));
      fs.writeFileSync(path.join(root,'verification','behavior-ui.png'),(await win.webContents.capturePage()).toPNG());
     }
    }
    fs.writeFileSync(path.join(root,`verification/${id}.png`),(await win.webContents.capturePage()).toPNG());console.log(JSON.stringify(result));}
   const photos=[];
   if(process.argv.includes('--photo-test')){
    for(const id of ids.filter(id=>/9271$|9371$/.test(id)&&!id.includes('fox'))){
     await win.webContents.executeJavaScript('window.irisTest.loadSkin('+JSON.stringify(id)+')');
     const test=await win.webContents.executeJavaScript('window.irisTest.photoTest()');
     photos.push(test);console.log('PHOTO',JSON.stringify(test));
     await new Promise(r=>setTimeout(r,350));
     fs.writeFileSync(path.join(root,'verification',id+'-photo-ui.png'),(await win.webContents.capturePage()).toPNG());
     await win.webContents.executeJavaScript('window.irisTest.exitPhoto()');
    }
   }
   const result={variants,photos,behaviors,ok:variants.length>0&&variants.every(v=>v.ok)};
   fs.writeFileSync(path.join(root,'verification/render-result.json'),JSON.stringify(result,null,2));
   fs.writeFileSync(path.join(root,'verification/desktop.png'),(await win.webContents.capturePage()).toPNG());
   quitting=true;controlServer?.close();app.exit(result.ok?0:1);
  }catch(e){console.error(e);controlServer?.close();app.exit(1);}
 }
});
app.on('before-quit',()=>{quitting=true;save();monitor.stop();clearInterval(voicePoll);controlServer?.close();backend?.stop();globalShortcut.unregisterAll();});
app.on('window-all-closed',()=>{if(selfTest)app.quit();});
