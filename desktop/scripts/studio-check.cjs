// Offline probe appended to renderer.mjs only in portrait-check's isolated browser.
const fs=require('node:fs'),path=require('node:path');
const probe=`
window.studio=async (id,mode,angle)=>{
 if($('skin').value!==id)await loadSkin(id);
 if(prefs.lighting!==mode)await updateSettings({lighting:mode});
 if(!ready||!secondary||!!studio!==(mode!=='classic'))throw Error('Lighting switch failed');
 const head=nodes[model.userData.anchors.head].getWorldPosition(new THREE.Vector3());
 const target=head.clone(),full=angle==='full',side=angle==='side';
 target.y-=full?.666:.024;
 const c=new THREE.PerspectiveCamera(30,full?.67:1,.01,30);
 c.position.copy(target).add(new THREE.Vector3(side?.66:0,0,side?-.75:-1).multiplyScalar(full?3.78:.89));
 c.lookAt(target);
 renderer.setPixelRatio(1);
 renderer.setSize(full?804:960,full?1200:960,false);
 renderer.setClearColor(0,0);
 drawFrame(c);
 const pic=document.createElement('canvas');pic.width=canvas.width;pic.height=canvas.height;
 const ctx=pic.getContext('2d');ctx.drawImage(canvas,0,0);
 const pixels=ctx.getImageData(0,0,pic.width,pic.height).data;
 let visible=0,clear=0;
 for(let i=3;i<pixels.length;i+=4){if(pixels[i]>120)visible++;if(pixels[i]===0)clear++;}
 if(visible<pic.width*pic.height*.033||!clear)throw Error('Alpha failure '+visible+'/'+clear);
 ctx.globalCompositeOperation='destination-over';ctx.fillStyle='#33364b';ctx.fillRect(0,0,pic.width,pic.height);
 return {image:pic.toDataURL(),local:studio?.uniforms.irisLocal.value.toArray(),visible};
};
window.motionCheck=async id=>{
 await updateSettings({lighting:'daylight',quality:'balanced',dynamics:'natural'});
 if(!secondary||!studio)throw Error('Rig unavailable');
 const panel=document.querySelector('.appearance');
 panel.open=true;
 if($('dynamics').getBoundingClientRect().bottom>panel.getBoundingClientRect().bottom)throw Error('Controls below fold');
 if(!$('lighting').offsetWidth||!$('dynamics').offsetWidth)throw Error('Missing controls');
 const layout={panel:$('panel').clientHeight,content:$('panel').scrollHeight,settingsHeight:panel.clientHeight,settingsContent:panel.scrollHeight};
 if(layout.panel+1<layout.content&&getComputedStyle($('panel')).overflowY==='hidden')throw Error('Clipped controls');
 panel.open=false;
 const groups=secondary.groups;
 if(!groups.hair||!groups.bangs||!groups.skirt||!(groups.cuffs||groups.ribbon))throw Error(JSON.stringify(groups));
 const gl=renderer.getContext(),p=new Uint8Array(4);
 const sync=()=>gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,p);
 const step=dt=>{
  advanceFrame(dt);
  for(const l of secondary.links)if(!(Math.abs(l.bone.quaternion.length()-1)<.0001&&Number.isFinite(l.particle.length())))throw Error('Invalid bone '+l.bone.name);
 };
 const result={id,layout,groups,neighbors:secondary.adjacent.length,format:studio.target.texture.type===THREE.HalfFloatType?'HDR16':'RGBA8',samples:studio.target.samples,clips:[]};
 drawFrame();sync();
 let begin=performance.now();
 for(let i=0;i<90;i++){advanceFrame(1/30);drawFrame();}
 sync();
 result.msPerFrame=+((performance.now()-begin)/90).toFixed(2);
 result.size=[canvas.width,canvas.height];
 $('portraitView').click();drawFrame();result.preview=canvas.toDataURL();$('resetCamera').click();
 for(const name of ['BoardAct0201','BoardAct1001','UiStand1']){
  await play(manifest.clips.findIndex(c=>c.name===name));
  for(let f=0;f<22;f++){step([1/60,1/30,1/12,.15][f%4]);if(f%7===0)drawFrame();}
  result.clips.push(name);
 }
 const stats={...secondary.metrics};
 const active=secondary.links.filter(l=>l.bone.quaternion.angleTo(l.base)>.001);
 result.moving=[...new Set(active.map(l=>l.kind))];
 if(!result.moving.includes('hair')||!result.moving.includes('skirt'))throw Error('Inactive secondary motion');
 if(gl.getError()!==gl.NO_ERROR)throw Error('WebGL error');
 const time=studioTime,pose=secondary.links.map(l=>l.bone.quaternion.clone());
 drawFrame();drawFrame();
 if(studioTime!==time||!secondary.links.every((l,i)=>l.bone.quaternion.equals(pose[i])))throw Error('Paused pose drift');
 if(stats.maxAngle>.151||stats.maxAngle<.00001)throw Error('Swing bounds');
 await updateSettings({dynamics:'gentle'});
 step(1/30);
 const source=secondary.links.map(l=>l.base.clone());
 await updateSettings({dynamics:'off'});
 if(!secondary.links.every((l,i)=>l.bone.quaternion.equals(source[i])))throw Error('Pose did not restore');
 for(const light of ['moon','auto','daylight']){await updateSettings({lighting:light});drawFrame();}
 await updateSettings({quality:'low'});
 if(secondary||studio||!$('lighting').disabled)throw Error('Budget mode failed');
 await updateSettings({selenaHD:false,quality:'high'});
 if(secondary||studio||model.getObjectByName('Iris_Wisps'))throw Error('Original fallback failed');
 await updateSettings({selenaHD:true,dynamics:'natural'});
 drawFrame();sync();
 result.highSamples=studio.target.samples;
 if(!secondary||!studio||gl.getError()!==gl.NO_ERROR)throw Error('High quality unavailable');
 return {...result,...stats};
};
`;
async function verify(js,root){
 const out=path.join(root,'verification','studio');
 fs.mkdirSync(out,{recursive:true});
 const save=(file,data)=>fs.writeFileSync(path.join(out,file+'.png'),Buffer.from(data.split(',')[1],'base64'));
 const records=[];
 for(const suffix of ['9271','9371']){
  const id='r5sailinnamd01'+suffix;
  for(const mode of ['classic','daylight','sunset','moon']){
   for(const angle of ['face','side','full']){
    const {image,local,visible}=await js('studio('+JSON.stringify(id)+',"'+mode+'","'+angle+'")');
    save(suffix+'-'+mode+'-'+angle,image);
    if(angle==='face')console.log(suffix,mode,local?.map(x=>x.toFixed(2)),visible);
   }
  }
  const {preview,...stats}=await js('motionCheck("'+id+'")');
  save(suffix+'-desktop',preview);
  console.log(stats);records.push(stats);
 }
 fs.writeFileSync(path.join(out,'checks.json'),JSON.stringify(records,null,2));
}
module.exports={probe,verify};
