// Standalone local rendering. No backend, control server, chat or settings file.
const {app,BrowserWindow,protocol,net}=require('electron');
const fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'..'),out=path.join(root,'verification','selena');
fs.mkdirSync(out,{recursive:true});
app.setPath('userData',fs.mkdtempSync(path.join(app.getPath('temp'),'iris-render-')));
protocol.registerSchemesAsPrivileged([{scheme:'iris',privileges:{standard:true,secure:true,supportFetchAPI:true,corsEnabled:true}}]);
const advanced=process.argv.includes('--ui')?require('./ui-check.cjs'):process.argv.includes('--studio')?require('./studio-check.cjs'):null;
const mock=`
window.iris={invoke:async key=>key==='config'?{selfTest:true,compact:false,settings:{skin:'r5sailinnamd019271',quality:'high',paused:true,selenaHD:false,lighting:'classic',dynamics:'off'}}:{},onEvent:cb=>window.dispatchIris=cb};
`;
const probe=`
window.studio=async(id,hd,view)=>{
 if($('selenaHD')&&prefs.selenaHD!==hd)await updateSettings({selenaHD:hd});
 if($('skin').value!==id)await loadSkin(id);
 if(!ready||$('assetStatus').textContent.includes('精修模型')!==hd)throw Error('model failed');
 if(!hd&&model.getObjectByName('Iris_Wisps'))throw Error('base geometry expected');
 if(hd&&!model.getObjectByName('Iris_Wisps'))throw Error('HD geometry expected');
 const head=nodes[model.userData.anchors.head].getWorldPosition(new THREE.Vector3());
 const target=head.clone(),full=view==='full',side=view==='side';
 target.y-=full?.666:.024;
 const dist=full?3.78:.89;
 const c=new THREE.PerspectiveCamera(30,full?.67:1,.01,30);
 c.position.copy(target).add(new THREE.Vector3(side?.66:0,0,side?-.75:-1).multiplyScalar(dist));c.lookAt(target);
 renderer.setPixelRatio(1);renderer.setSize(full?804:960,full?1200:960,false);renderer.setClearColor(0x33364b,1);
 renderer.render(scene,c);
 return {url:canvas.toDataURL(),tris:renderer.info.render.triangles,calls:renderer.info.render.calls,status:$('assetStatus').textContent};
};
window.checkModes=async()=>{
    const log=[];
    for(const id of ['r5sailinnamd019271','r5sailinnamd019371']){
     if($('skin').value!==id)await loadSkin(id);
     for(const [quality,selenaHD,mode] of [['balanced',true,'精修模型'],['low',true,'材质增强'],['balanced',false,'']]){
      await updateSettings({quality,selenaHD});
      const status=$('assetStatus').textContent;
      if(!ready||!status.includes(mode)||!!model.getObjectByName('Iris_Wisps')!==(mode==='精修模型'))throw Error(status);
      renderer.render(scene,camera);
      if(selenaHD&&quality==='balanced'){
       for(const name of ['BoardAct0201','BoardAct1001','UiStand1']){
        const index=manifest.clips.findIndex(c=>c.name===name);
        if(index<0)throw Error(name);
        await play(index);mixer.update(.24);renderer.render(scene,camera);
        if(!activeAction.getClip().tracks.length)throw Error(name);
       }
      }
      resize();
      const gl=renderer.getContext(),pixel=new Uint8Array(4);
      const sync=()=>gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
      renderer.render(scene,camera);sync();
      if(canvas.clientWidth!==360)throw Error('unexpected desktop width '+canvas.clientWidth);
      const image=canvas.toDataURL();
      let closeup;
      if(mode==='精修模型'){
       const target=controls.target.clone();
       $('portraitView').click();
       if($('portraitView').getAttribute('aria-pressed')!=='true')throw Error('near view');
       renderer.render(scene,camera);closeup=canvas.toDataURL();
       $('resetCamera').click();
       if(!controls.target.equals(target)||$('portraitView').getAttribute('aria-pressed')!=='false')throw Error('reset view');
      }
      const begin=performance.now();
      for(let f=0;f<60;f++){mixer.update(1/60);renderer.render(scene,camera);}
      sync();
      const msPerFrame=+((performance.now()-begin)/60).toFixed(2);
      log.push({id,quality,selenaHD,status,image,closeup,msPerFrame,width:canvas.width,height:canvas.height,textureMiB});
     }
    }
    await loadSkin('r5sailinnamd010031');await updateSettings({selenaHD:true});
    if($('selenaHD').parentElement.style.display!=='none'||model.getObjectByName('Iris_Wisps'))throw Error('unrelated skin changed');
    return log;
};
`;
let failed=false;const records=[];
app.whenReady().then(async()=>{
 protocol.handle('iris',req=>{
  const file=path.resolve(root,'.'+decodeURIComponent(new URL(req.url).pathname));
  if(!file.startsWith(root+path.sep))return new Response('',{status:403});
  if(file===path.join(root,'renderer.mjs'))return new Response(mock+fs.readFileSync(file,'utf8')+(advanced?.probe??probe),{headers:{'Content-Type':'text/javascript'}});
  return net.fetch(pathToFileURL(file).href);
 });
 const w=new BrowserWindow({width:940,height:760,useContentSize:true,show:false,webPreferences:{backgroundThrottling:false}});
 if(process.argv.includes('--face'))w.webContents.setAudioMuted(true);
 if(process.argv.includes('--ui'))w.webContents.setBackgroundThrottling(false);
 const js=s=>w.webContents.executeJavaScript(s);
 w.webContents.on('console-message',e=>{if(e.level==='error'){failed=true;console.error(e.message)}});
 await w.loadURL('iris://app/index.html');
 for(let i=0;i<150&&!(await js('!!window.studio'));i++)await new Promise(r=>setTimeout(r,100));
 if(advanced){
  await js("document.getElementById('selenaHD').click()");
  for(let i=0;i<120&&!(await js("irisTest.getState().ready && document.getElementById('assetStatus').textContent.includes('精修模型')"));i++)await new Promise(r=>setTimeout(r,100));
  await advanced.verify(js,root,w);
  if(advanced.review){
   await w.loadFile(path.join(root,'models','表情与口型.html'));
   await advanced.review(js);
  }
 }else{
 for(const hd of process.argv.includes('--base')?[false]:[false,true]){
  for(const suffix of ['9271','9371']){
   const id='r5sailinnamd01'+suffix;
   for(const view of ['face','full','side']){
    const {url,...stats}=await js("studio('"+id+"',"+hd+",'"+view+"')");
    const label=suffix+'-'+(hd?'hd':'base')+'-'+view;
    fs.writeFileSync(path.join(out,label+'.png'),Buffer.from(url.split(',')[1],'base64'));
    if(view==='face'){console.log(label,stats);records.push({label,...stats});}
   }
   const check=await js('irisTest.run()');if(!check.ok)throw Error(JSON.stringify(check));
  }
 }
 if(!process.argv.includes('--base')){
  const modes=await js('checkModes()');
  for(const mode of modes){
   const label=mode.id.slice(-4)+'-'+(mode.selenaHD?mode.quality:'base');
   fs.writeFileSync(path.join(out,label+'-desktop.png'),Buffer.from(mode.image.split(',')[1],'base64'));
   if(mode.closeup)fs.writeFileSync(path.join(out,label+'-near.png'),Buffer.from(mode.closeup.split(',')[1],'base64'));
   delete mode.closeup;delete mode.image;
   console.log(label,mode.width,mode.height,mode.msPerFrame,'ms/frame',mode.textureMiB,'MiB textures');
  }
  fs.writeFileSync(path.join(out,'checks.json'),JSON.stringify({records,modes,failed},null,2));
 }
 }
 if(fs.existsSync(path.join(root,'models','对照.html'))){
  await w.loadFile(path.join(root,'models','对照.html'));
  const verified=await js(`(async()=>{
   let n=0;
   for(const light of document.querySelectorAll('[data-light]'))for(const variant of document.querySelectorAll('[data-id]')){
    light.click();
    variant.click();
    for(const view of document.querySelectorAll('[data-view]')){
     view.click();
     await Promise.all(Array.from(document.images,im=>im.decode()));
     const [right,left]=document.images;
     if(!right.src.includes(variant.dataset.id+'-'+(light.dataset.light==='classic'?'hd':light.dataset.light)+'-'+view.dataset.view)||right.naturalWidth!==left.naturalWidth)throw Error('missing comparison');
     for(const btn of document.querySelectorAll('[data-x]')){
      btn.click();if(document.querySelector('input').value!==btn.dataset.x)throw Error('comparison slider');
     }
     n++;
    }
   }
   return n;
  })()`);
  if(verified!==24)throw Error('incomplete review');
  console.log('Compared',verified,'pairs');
 }
 app.exit(failed?1:0);
}).catch(e=>{console.error(e);app.exit(1)});
