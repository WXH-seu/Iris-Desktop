const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
module.exports=async(js,root,w)=>{
 const out=path.join(root,'verification','ui');fs.mkdirSync(out,{recursive:true});
 const snap=async label=>{
  await js('new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true)))))');
  await new Promise(r=>setTimeout(r,750));
  await w.webContents.capturePage();
  await new Promise(r=>setTimeout(r,240));
  const shot=await w.webContents.capturePage();
  fs.writeFileSync(path.join(out,label+'.png'),shot.resize({width:940}).toPNG());
 };
 await js(`(async()=>{
  const old=window.iris.invoke;
  window.iris.invoke=async(k,a)=>k==='voiceStatus'?{ready:true,loaded:false}:k==='pgr'?{text:'离线测试结果'}:old(k,a);
  await window.dispatchIris({event:'connection',payload:{connected:true}});
  document.querySelector('#paused').click();
  await Promise.all(Array.from(document.images,img=>img.decode()));
 })()`);
 await new Promise(r=>setTimeout(r,1800));
 w.webContents.setAudioMuted(true);
 const sample=path.join(root,'verification','voice-example.wav');
 if(fs.existsSync(sample)){
  const wav=fs.readFileSync(sample).toString('base64');
  assert.ok(await js('checkDelivery('+JSON.stringify(wav)+')'));
  console.log('Voice tone, lip clock, expression, two chunks and interruption passed');
 }
 for(const page of ['chat','appearance','sound','queries']){
  await js(`document.querySelector('[data-view="${page}"]').click()`);
  await snap('pet-'+page);
  assert.ok(await js("document.querySelector('#panel').scrollWidth<=document.querySelector('#panel').clientWidth+1"));
 }
 await js("document.querySelector('[data-query=玩家]').click()");
 assert.ok(await js("document.querySelector('.message.assistant .body').textContent==='离线测试结果'"));
 await snap('pet-dialog');
 await js(`document.querySelector('[data-view="appearance"]').click();document.querySelector('[data-skin="r5sailinnamd019371"]').click()`);
 for(let i=0;i<80&&!await js("irisTest.getState().ready");i++)await new Promise(r=>setTimeout(r,100));
 assert.equal(await js("document.querySelector('.look[aria-pressed=true]').dataset.skin"),'r5sailinnamd019371');
 await js("document.querySelector('#moods button').click();document.querySelector('[data-view=chat]').click();document.querySelector('#quickVoice').click()");
 assert.ok(await js("document.querySelector('#voice').checked"));
 w.setContentSize(720,480);
 await snap('pet-small');
 console.log('Desktop navigation, query, skin, mood and voice passed');
};
