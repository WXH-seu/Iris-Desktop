// Offline Electron smoke test using a private port and the actual local weights.
// No desktop instance, config file, existing worker or chat session is modified.
const {app,BrowserWindow}=require('electron');
const fs=require('node:fs'),path=require('node:path'),net=require('node:net');
const assert=require('node:assert/strict');
const {once}=require('node:events');
app.setPath('userData',fs.mkdtempSync(path.join(app.getPath('temp'),'iris-voice-test-')));
async function verify(){
 const {IrisBackend}=await import('../backend.mjs');
 const backend=new IrisBackend(),endpoint=backend.voiceEndpoint;
 const server=net.createServer();
 server.listen(0,'127.0.0.1');await once(server,'listening');
 const {port}=server.address();
 await new Promise(resolve=>server.close(resolve));
 const start=endpoint.start,post=endpoint.post.bind(endpoint);
 let worker,starts=0;
 endpoint.start=async port=>{starts++;return worker=await start(port);};
 endpoint.post=(voice,...args)=>post({...voice,port},...args);
 try{
  const wav=await backend.speak('指挥官，我在。语音服务已经恢复。');
  assert.equal(starts,1);
  const player=new BrowserWindow({show:false,webPreferences:{backgroundThrottling:false}});
  player.webContents.setAudioMuted(true);
  await player.loadURL('about:blank');
  const result=await player.webContents.executeJavaScript(`(async()=>{
   const sound=new Audio('data:audio/wav;base64,${wav.toString('base64')}');
   const end=new Promise((resolve,reject)=>{
    sound.onended=()=>resolve(sound.duration);
    sound.onerror=()=>reject(Error('decode failed'));
    setTimeout(()=>reject(Error('playback timeout')),25000);
   });
   await sound.play();
   return {duration:await end,ended:sound.ended};
  })()`,true);
  assert.ok(result.ended&&result.duration>.5);
  const folder=path.resolve(__dirname,'../verification/voice-check');
  fs.mkdirSync(folder,{recursive:true});
  fs.writeFileSync(path.join(folder,'recovered.wav'),wav);
  const report={starts,...result,sampleRate:wav.readUInt32LE(24),bytes:wav.length};
  fs.writeFileSync(path.join(folder,'recovery.json'),JSON.stringify(report,null,2));
  console.log(JSON.stringify(report));
 }finally{
  if(worker&&worker.exitCode===null)worker.kill();
 }
}
app.whenReady().then(verify).then(()=>app.exit(0)).catch(error=>{console.error(error);app.exit(1);});
