const fs=require('node:fs'),path=require('node:path');
const probe=`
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
