const fs=require('node:fs'),path=require('node:path');
const probe=`
window.checkDelivery=async(wav)=>{
 const original=api.invoke;
 const check=(value,info)=>{if(!value)throw Error('voice delivery '+info)};
 try{
  for(const streaming of [false,true]){
   api.invoke=async(k,arg)=>{
    if(k==='speechUnits')return [];
    if(k!=='speakStream')return original(k,arg);
    if(!streaming)return wav;
    for(let i=0;i<2;i++)await handleEvent({event:'speechPart',payload:{generation:arg.generation,wav}});
    return null;
   };
   const mode=streaming?'care':'joy';
   $('voiceTone').value=mode;$('voiceTone').dispatchEvent(new Event('change'));
   await new Promise(r=>setTimeout(r,60));
   check(prefs.voiceTone===mode,'setting');
   check(await speak('指挥官，你好。'),'start');
   check(spokenCue?.cue.mood===mode,'mood');
   check(!!lipTrack&&!!expression,'lip');
   if(streaming)check(lipTrack.tracks.length===2,'stream clock');
   else check(Math.abs(lipTrack.duration-currentAudio.duration)<.025,'audio clock');
   for(let i=0;i<6;i++)advanceFrame(.05);
   check(expression.mix[mode]>.35&&behavior.brain.state==='speaking','expression');
   stopAudio();
   check(!spokenCue&&!lipTrack&&!currentAudio&&expression.cueEnds<=expression.time,'cleanup');
  }
 }finally{api.invoke=original;stopAudio();await updateSettings({voiceTone:'auto'});}
 return true;
};
window.studio=async(id)=>{
 if($('skin').value!==id)await loadSkin(id);
 const head=nodes[model.userData.anchors?.head];
 const full=!id.startsWith('r5sailinnamd');
 const target=full?controls.target.clone():head.getWorldPosition(new THREE.Vector3());
 if(!full)target.y-=.065;
 const cam=new THREE.PerspectiveCamera(30,1,.01,100);
 const distance=full?cameraBase*.85:1.08;
 cam.position.copy(target).add(new THREE.Vector3(0,0,-distance));cam.lookAt(target);
 renderer.setPixelRatio(1);renderer.setSize(560,560,false);renderer.setClearColor(0,0);
 drawFrame(cam);
 return canvas.toDataURL('image/webp',.95);
};`;
async function verify(js,root,w){
 if(process.argv.includes('--cards')){
  const dir=path.join(root,'art');fs.mkdirSync(dir,{recursive:true});
  for(const id of await js('irisTest.ids()')){
   const url=await js('studio('+JSON.stringify(id)+')');
   if(!url.startsWith('data:image/webp'))throw Error('image format');
   fs.writeFileSync(path.join(dir,id+'.webp'),Buffer.from(url.split(',')[1],'base64'));
   console.log(id);
  }
  return;
 }
 await require('./ui-pages.cjs')(js,root,w);
}
module.exports={probe,verify};
