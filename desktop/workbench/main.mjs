import {app,BrowserWindow,ipcMain,Menu,Tray,shell,nativeImage} from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import {root,call,location} from './services.mjs';
const here=path.join(root,'workbench'),testing=process.argv.includes('--ui-test');
const localCheck=process.argv.includes('--read-check');
if(testing||localCheck)app.setPath('userData',fs.mkdtempSync(path.join(app.getPath('temp'),'iris-workbench-')));
let win,tray,quitting=false;
function show(args=[]){
 if(!win)return;
 if(win.isMinimized())win.restore();
 win.show();win.focus();
 if(args.includes('--chat-settings'))win.webContents.send('page','chat');
}
function quit(){quitting=true;app.quit();}
if(!app.requestSingleInstanceLock())app.quit();
else{
 app.on('second-instance',(_,argv)=>show(argv));
 app.on('before-quit',()=>quitting=true);
 app.whenReady().then(async()=>{
  Menu.setApplicationMenu(null);
  win=new BrowserWindow({width:1140,height:795,minWidth:840,minHeight:560,show:false,useContentSize:true,
   backgroundColor:'#f4f6fc',title:'伊利斯 · Agent 工作台',webPreferences:{preload:path.join(here,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true,backgroundThrottling:!testing}});
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));win.webContents.on('will-navigate',event=>event.preventDefault());
  win.on('close',event=>{if(!quitting&&!testing){event.preventDefault();win.hide();}});
  if(testing)win.webContents.on('console-message',e=>{if(e.level==='error')console.error(e.message);});
  const fixture=testing?await import('./test-fixture.mjs'):null;
  ipcMain.handle('workbench',async(event,action,value)=>{
   if(event.sender!==win.webContents)throw Error('未知窗口');
   if(fixture)return fixture.handle(action,value);
   if(localCheck&&!['current','status','startupState'].includes(action))throw Error('read-only verification');
   if(action==='quit'){setImmediate(quit);return true;}
   if(action==='directory'){
    if(await shell.openPath(location(value)))throw Error('无法打开目录');
    return true;
   }
   return call(action,value);
  });
  await win.loadFile(path.join(here,'index.html'));

  const image=await win.webContents.executeJavaScript(`(async()=>{const img=document.querySelector('.brand img');await img.decode();const c=document.createElement('canvas');c.width=c.height=48;c.getContext('2d').drawImage(img,0,0,48,48);return c.toDataURL()})()`);
  const logo=nativeImage.createFromDataURL(image);win.setIcon(logo);
  if(logo.isEmpty())throw Error('图标载入失败');
  if(testing){
   await fixture.check(win);app.exit(0);return;
  }
  if(localCheck){
   const js=expression=>win.webContents.executeJavaScript(expression);
   for(let i=0;i<200&&!await js("!!document.getElementById('checked').textContent");i++)await new Promise(r=>setTimeout(r,100));
   const result=await js("['checked','voiceStatus','petStatus','gatewayStatus','qqStatus','toast'].map(id=>document.getElementById(id).textContent)");
   console.log(JSON.stringify(result));app.exit(!result[0]||result[5]?1:0);return;
  }
  tray=new Tray(logo);tray.setToolTip('伊利斯 · Agent 工作台');tray.on('click',()=>show());
  tray.setContextMenu(Menu.buildFromTemplate([{label:'打开工作台',click:()=>show()},...['start','stop'].map((key,i)=>({label:i?'停止 Agent…':'启动 Agent…',click:()=>{show();win.webContents.send('page',key);}})),{type:'separator'},{label:'退出工作台',click:()=>{show();win.webContents.send('page','quit');}}]));
  if(!process.argv.includes('--tray'))show(process.argv);
 }).catch(e=>{console.error(e.message);app.exit(1);});
}
