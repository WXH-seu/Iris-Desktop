import * as THREE from 'three';

export const hasVariant=id=>/^r5sailinnamd01(9271|9371)$/.test(id);
export async function loadVariant(loader,base,entry,manifest,prefs){
 const enhanced=hasVariant(entry.id)&&prefs.selenaHD;
 // Keep the lightweight original in power-saving mode.
 if(enhanced&&prefs.quality!=='low'){
  try{return {asset:await loader.loadAsync(base+'iris-hd.glb'),mode:'精修模型'};}
  catch(e){console.warn('精修模型载入失败，保留材质增强',e);}
 }
 return {asset:await loader.loadAsync(base+manifest.model),mode:enhanced?'材质增强':''};
}

const parts={
 face:`
  // Soft, warm penumbra. Suppress the hard specular on the nose.
  vec3 lift=mix(vec3(.82,.69,.74),vec3(1.00,.978,.985),smoothstep(-.16,.62,nl));
  ink=albedo*lift+vec3(.022,.009,.008)*smoothstep(.15,.65,albedo.r);
  ink+=rim*vec3(.095,.05,.06);
  ink*=1.-.17*edge;
 `,
 eye:`
  vec2 p=vec2(abs(bindPoint.x)-.030,bindPoint.z+1.525);
  float glint=1.-smoothstep(.0007,.00145,length(p-vec2(.0024,-.0035)));
  float glow=1.-smoothstep(.0,.009,length(p-vec2(0.,.004)));
  ink=albedo*.96+accent*.052*glow;
  ink=mix(ink,vec3(1.,.99,.96),glint*.92);
 `,
 hair:`
  float band=exp(-pow(abs(N.y-.36)*6.,2.))*(.24+.76*diffuseStep);
  vec3 silk=mix(vec3(.51,.47,.75),vec3(1.10,1.15,1.32),diffuseStep);
  ink=albedo*silk+accent*(.058*band+.095*rim+.007*diffuseStep);
  ink+=accent*pow(nh,32.)*.049;
  ink*=1.-.43*edge;
 `,
 metal:`
  float bounce=smoothstep(.57,.63,nh)-smoothstep(.74,.81,nh);
  ink=albedo*mix(.55,.98,diffuseStep)+albedo*.13*bounce;
  ink+=mix(accent,vec3(1.),.62)*(.31*pow(nh,55.)+.14*rim);
  ink*=1.-.32*edge;
 `,
 body:`
  ink=albedo*mix(vec3(.70,.56,.64),vec3(1.0,.95,.973),smoothstep(-.15,.65,nl));
  ink+=rim*vec3(.14,.102,.119)+.017*pow(nh,16.);
  ink*=1.-.21*edge;
 `,
 fabric:`
  ink=albedo*mix(vec3(.57,.56,.76),vec3(.965,.966,1.),diffuseStep);
  ink+=accent*(.094*rim+.046*pow(nh,22.));
  ink*=1.-.26*edge;
 `,
 veil:`
  ink=albedo*mix(vec3(.63,.63,.81),vec3(.965,.965,1.),diffuseStep);
  ink+=accent*(.095*rim+.029*pow(nh,28.));
  diffuseColor.a=clamp(diffuseColor.a*(1.+.14*rim),0.,1.);
 `
};
function kindOf(name){
 if(/Face/.test(name))return 'face';
 if(/Eye/.test(name))return 'eye';
 if(/Hair|Wisps/.test(name))return 'hair';
 if(/Metal|Jewelry|Hua|Iris_/.test(name))return 'metal';
 if(/Body/.test(name))return 'body';
 if(/Alpha|Upper/.test(name))return 'veil';
 return 'fabric';
}
export function shadeSelena(model,id){
 const sea=id.endsWith('9271'),seen=new Set();
 model.traverse(obj=>{
  if(!obj.isMesh)return;
  for(const mat of [].concat(obj.material)){
   if(seen.has(mat)||mat.userData.family!=='character'||!mat.isMeshStandardMaterial)continue;
   seen.add(mat);
   const kind=kindOf(mat.name);
   const render=mat.userData.render;
   // Opposite windings are already exported as separate primitives.
   if(render?.cull==='back')mat.side=THREE.FrontSide;
   if(mat.transparent)mat.forceSinglePass=true;
   if(mat.map)mat.map.anisotropy=4;
   mat.normalScale?.setScalar(kind==='body'?.31:.53);
   mat.customProgramCacheKey=()=> 'selena-v1-'+kind+'-'+sea;
   mat.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 bindPoint;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nbindPoint=position;');
    shader.fragmentShader='varying vec3 bindPoint;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
     vec3 albedo=diffuseColor.rgb;
     vec3 accent=${sea?'vec3(.43,.72,1.)':'vec3(.78,.64,1.)'};
     vec3 V=normalize(vViewPosition),N=normal;
     if(dot(N,V)<0.)N=-N;
     vec3 L=normalize(vec3(-.48,.68,.74));
     float nl=dot(N,L),nv=saturate(dot(N,V)),nh=saturate(dot(N,normalize(V+L)));
     float diffuseStep=.68*smoothstep(.065,.19,nl)+.32*smoothstep(-.28,.79,nl);
     float rim=pow(1.-nv,3.)*smoothstep(-.63,.53,N.y+.4*N.x);
     float edge=1.-smoothstep(.035,.135+min(fwidth(nv),.12),nv);
     vec3 ink;
     ${parts[kind]}
     // A soft shoulder retains embroidery on pale silk and iris highlights.
     vec3 over=max(ink-.66,vec3(0.));
     outgoingLight=max(min(ink,vec3(.66))+.34*(1.-exp(-over/.34)),vec3(0.));
     #include <opaque_fragment>
    `);
   };
   mat.needsUpdate=true;
  }
 });
}
