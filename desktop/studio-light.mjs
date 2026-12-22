import * as T from 'three';

const lights={
 daylight:[[.48,.66,-.78],[1.03,1.0,.98],[.45,.68,1.16]],
 sunset:[[-.79,.33,-.54],[1.18,.86,.76],[1.36,.61,.49]],
 moon:[[.63,.46,-.56],[.69,.79,1.1],[.46,.67,1.65]]
};
export function lightAt(mode,hour){
 return mode==='auto'?(hour<6||hour>=20?'moon':hour>=17||hour<8?'sunset':'daylight'):mode;
}
const common=`
 varying vec3 irisBind;
 uniform vec3 irisSun,irisSky,irisKey,irisLocal;
 uniform float irisTime;
 uniform float irisBlush;
 // Continuous, linear HDR sky with two bright studio strips above the horizon.
 vec3 skyRadiance(vec3 r){
  float horizon=exp(-abs(r.y)*7.);
  float sun=pow(max(dot(r,irisSun),0.),54.);
  float strip=smoothstep(.86,.96,abs(r.x))*smoothstep(-.2,.2,r.y);
  return mix(vec3(.14,.105,.16),irisSky*.74,smoothstep(-.27,.55,r.y))
   +irisKey*(sun*4.8+.62*horizon)+irisSky*strip*1.6;
 }
 float oval(vec2 xy,vec2 radius){return (length(xy/radius)-1.)*min(radius.x,radius.y);}
 float strandLobe(vec3 strand,vec3 halfV,float shift,float power){
  float d=dot(strand,halfV)-shift;
  return exp(-power*d*d);
 }
`;
const shading={
 face:`
  // Analytic signed distances in millimetres, independent of UV seams.
  vec2 p=vec2(irisBind.x,-irisBind.z-1.518)*1000.;
  vec3 fl=irisLocal;
  float side=fl.x,front=-fl.y;
  float h=abs(side);
  float terminator=oval(p-vec2(side*48.,7.),vec2(88.-h*19.,80.));
  float cheek=1.-smoothstep(-6.,5.,terminator);
  float nose=oval(p-vec2(-side*6.,-12.),vec2(3.+h*4.,4.8));
  float noseShade=(1.-smoothstep(-2.,3.,nose))*h;
  float fringe=19.+.28*abs(p.x)+3.*sin(.24*p.x+side)-p.y;
  float bangs=1.-smoothstep(-2.,8.,fringe);
  float lit=smoothstep(-.26,.24,front)*cheek;
  vec3 soft=mix(vec3(.70,.57,.68),vec3(1.02,.99,.98),lit);
  float form=smoothstep(-.12,.65,nl);
  float mouth=1.-smoothstep(-1.,3.,oval(p-vec2(0.,-34.),vec2(9.,4.)));
  soft*=mix(vec3(.91,.84,.89),vec3(1.025),form);
  soft+=vec3(.038,.016,.014)*exp(-abs(terminator)*.19)*smoothstep(-.18,.22,front);
  ink=base*soft*(1.-.13*noseShade-.145*bangs-.035*mouth);
  float blush=1.-smoothstep(-3.,6.,oval(vec2(abs(p.x)-34.,p.y+7.),vec2(11.,5.)));
  ink+=(vec3(.034,.002,.006)+irisBlush*vec3(.06,-.14,-.08))*blush+vec3(.05,.017,.016)*rim;
  ink+=vec3(.079,.061,.055)*(1.-smoothstep(0.,2.8,length(p-vec2(side*2.,-9.))));
 `,
 eye:`
  vec2 p=vec2(abs(irisBind.x)-.030,irisBind.z+1.525)*1000.;
  float glow=1.-smoothstep(0.,9.,length(p-vec2(0.,4.)));
  vec2 parallax=vec2(V.x,-V.y)*1.35;
  float glint=length(p-vec2(1.65+irisLocal.x*1.9,-3.1)-parallax);
  float ring=length((p-parallax*.35)*vec2(1.,.82));
  float limbal=smoothstep(5.,7.2,ring)*(1.-smoothstep(7.2,8.1,ring));
  float dot2=length(p-vec2(-3.6,2.8));
  ink=base*mix(.78,.975,smoothstep(-5.,4.,p.y))+accent*.082*glow;
  ink*=1.-.19*limbal;
  ink+=accent*(.045+.13*fresnel)*(1.-smoothstep(4.,8.,ring))*max(0.,p.y*.11);
  ink=mix(ink,irisKey*1.62,1.-smoothstep(.56,1.42,glint));
  ink+=accent*.59*(1.-smoothstep(.1,.85,dot2));
 `,
 hair:`
  vec3 strand=vec3(.0,1.,.0);
  #ifdef IRIS_STRANDS
    strand=normalize(irisDirection+vec3(.00001));
    if(strand.y<0.)strand=-strand;
  #endif
  strand=normalize(strand-N*dot(strand,N)+vec3(.0001));
  float wave=dot(irisBind,vec3(816.,107.,63.));
  float grain=.5+.5*sin(wave)*(1.-smoothstep(.5,3.,fwidth(wave)));
  float primary=strandLobe(strand,H,.04+.022*grain,68.);
  float secondary=strandLobe(strand,H,-.18,160.);
  float cap=exp(-pow(abs(N.y-.36)*5.8,2.));
  float fine=strandLobe(strand,H,-.09+.04*grain,260.)*smoothstep(-.2,.6,nl);
  float sheen=.014*fine+(.032*primary+.018*secondary+.052*cap)*(.7+.3*grain);
  ink=base*mix(vec3(.49,.47,.74),vec3(1.13,1.12,1.33),band);
  ink+=accent*(sheen*(.29+.71*band)+rim*.136)+irisReflection*.008;
  ink*=1.-.35*edge;
 `,
 body:`
  float skin=smoothstep(.045,.22,base.r-base.b*.72);
  float transmission=pow(1.-nv,2.4)*(.25+.75*max(-nl,0.));
  vec3 warm=mix(vec3(.66,.50,.58),vec3(1.,.97,.99),smoothstep(-.18,.64,nl));
  vec3 tissue=base*warm+vec3(1.,.44,.34)*(.159*transmission+.061*rim)+.022*pow(nh,19.);
  vec3 leather=base*mix(.57,1.,band)+irisReflection*.014+.048*pow(nh,36.);
  ink=mix(leather,tissue,skin);
  ink*=1.-.2*edge;
 `,
 metal:`
  float enamel=smoothstep(.075,.32,base.b-base.r);
  vec3 refractDir=refract(-V,N,.665);
  vec3 glass=skyRadiance(transformDirectionByInverseViewMatrix(refractDir,viewMatrix));
  ink=base*mix(.61,1.04,band)+irisReflection*(.055+.19*fresnel)*(.3+base);
  ink+=irisKey*(.40+.13*fresnel)*pow(nh,72.)+accent*rim*.16;
  ink+=enamel*(glass*base*.26+accent*pow(nh,18.)*.07);
 `,
 pearl:`
  ink=base*mix(.52,1.02,smoothstep(-.65,.8,nl));
  ink+=mix(vec3(.92,.55,.76),accent,nv)*(.10+.14*rim)+irisReflection*.072;
  ink+=vec3(.77)*pow(nh,47.);
 `,
 jewel:`
  vec3 inner=skyRadiance(transformDirectionByInverseViewMatrix(refract(-V,N,.59),viewMatrix));
  ink=base*(.4+.56*band+inner*.62)+irisReflection*(.065+.36*fresnel);
  ink+=accent*.32*pow(nh,22.)+irisKey*1.2*pow(nh,90.);
 `,
 cloth:`
  float silk=pow(1.-nv,2.)*(.48+.52*band);
  float trim=smoothstep(.09,.25,base.r-base.b)*smoothstep(.05,.38,base.g);
  ink=base*mix(vec3(.56,.55,.76),vec3(.98,.975,1.),band);
  float weave=sin(irisBind.z*470.)*sin(irisBind.x*520.)*(1.-smoothstep(.002,.006,fwidth(irisBind.z)));
  ink*=1.+.017*weave;
  ink+=accent*(.101*silk+.041*pow(nh,20.))+irisReflection*trim*.088;
  ink*=1.-.21*edge;
 `,
 veil:`
  float gauze=pow(1.-nv,2.)*(.5+.5*band);
  ink=base*mix(vec3(.62,.61,.81),vec3(.99,.98,1.),band);
  ink+=accent*(.12*gauze+.034*pow(nh,26.));
  diffuseColor.a=clamp(diffuseColor.a*(1.+.125*rim),0.,1.);
  #ifdef SEA_FABRIC
   float path=irisBind.z*28.+sin(irisBind.x*33.+irisTime*.85)*1.7+irisTime*1.39;
   float caustic=pow(.5+.5*cos(path),12.)*smoothstep(.09,.57,abs(irisBind.z+1.4));
   ink+=accent*(.038*caustic+.012*rim);
  #else
   float embroidery=smoothstep(.04,.24,abs(base.r-base.b));
   ink+=mix(vec3(1.,.56,.72),irisSky,nv)*embroidery*.075*pow(nh,9.);
  #endif
 `
};
function surface(name){
 if(name.includes('Pearl'))return 'pearl';
 if(/Sapphire|Lagoon/.test(name))return 'jewel';
 if(/Hair|Wisps/.test(name))return 'hair';
 if(/Metal|Jewelry|Hua|Iris_/.test(name))return 'metal';
 if(/Alpha|Upper/.test(name))return 'veil';
 return ['Face','Eye','Body'].find(k=>name.includes(k))?.toLowerCase()??'cloth';
}
function apply(mat,sea,uniforms,geometry,morphs){
 const kind=surface(mat.name);
 if(mat.userData.render?.cull==='back')mat.side=T.FrontSide;
 if(mat.transparent){mat.forceSinglePass=true;if(kind==='veil')mat.depthWrite=false;}
 if(mat.map)mat.map.anisotropy=8;
 mat.normalScale?.setScalar(kind==='body'?.26:.47);
 const strands=kind==='hair'&&geometry.hasAttribute('tangent');
 if(strands)geometry.setAttribute('irisFiber',geometry.getAttribute('tangent'));
 const face=kind==='face'&&morphs?.eye01!==undefined&&geometry.morphTargetsRelative;
 const eye=kind==='eye'&&morphs?.pupil03!==undefined&&geometry.morphTargetsRelative;
 const delta=name=>morphs?.[name]===undefined?'vec3(0.)':'getMorph(gl_VertexID,'+morphs[name]+',0).xyz';
 mat.customProgramCacheKey=()=> 'iris-light-6-'+kind+'-'+sea+'-'+strands+'-'+JSON.stringify(morphs);
 mat.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,uniforms);
  shader.vertexShader='varying vec3 irisBind;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nirisBind=position;');
  if(face||eye){
   const extra=face?
    'transformed+='+delta('eye01')+'*(side*irisMicro.x+irisMicro.y)+'+delta('mouth11')+'*side*irisMicro.z+'+delta('eyebrow06')+'*side*irisMicro.w;':
    'transformed+=mix('+delta('pupil03')+','+delta('pupil04')+',step(0.,side))*irisConvergence;';
   shader.vertexShader='uniform vec4 irisMicro;uniform float irisConvergence;\n'+shader.vertexShader.replace('#include <morphtarget_vertex>',
    '#include <morphtarget_vertex>\n#ifdef USE_MORPHTARGETS\nfloat side=smoothstep(-.006,.006,position.x)*2.-1.;'+extra+'\n#endif\n');
  }
  if(strands){
   // Three omits vTangent on materials without normal maps. Transform the
   // UV frame with the same skin matrix as the mesh, including those cases.
   shader.vertexShader='attribute vec4 irisFiber; varying vec3 irisDirection;\n'+shader.vertexShader.replace('#include <skinnormal_vertex>',`
    #include <skinnormal_vertex>
    vec3 fiberT=irisFiber.xyz;
    vec3 fiberB=cross(normal,fiberT)*irisFiber.w;
    vec3 fiber=abs(fiberT.z)>abs(fiberB.z)?fiberT:fiberB;
    if(fiber.z>0.)fiber=-fiber;
    #ifdef USE_SKINNING
     fiber=mat3(skinMatrix)*fiber;
    #endif
    irisDirection=mat3(modelViewMatrix)*fiber;
   `);
   shader.fragmentShader='#define IRIS_STRANDS\nvarying vec3 irisDirection;\n'+shader.fragmentShader;
  }
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\n'+common)
   .replace('#include <opaque_fragment>',`
    vec3 base=diffuseColor.rgb;
    vec3 accent=${sea?'vec3(.43,.70,1.)':'vec3(.81,.65,1.)'};
    vec3 V=normalize(vViewPosition),N=normal;
    if(dot(N,V)<0.)N=-N;
    vec3 L=normalize(mat3(viewMatrix)*irisSun),H=normalize(L+V);
    float nl=dot(N,L),nv=saturate(dot(N,V)),nh=saturate(dot(N,H));
    float band=.61*smoothstep(.025,.19,nl)+.39*smoothstep(-.35,.85,nl);
    float fresnel=pow(1.-nv,4.);
    float rim=pow(1.-nv,2.55)*smoothstep(-.65,.52,N.y+.42*N.x);
    float edge=1.-smoothstep(.024,.102+min(fwidth(nv),.13),nv);
    vec3 irisReflection=skyRadiance(transformDirectionByInverseViewMatrix(reflect(-V,N),viewMatrix));
    vec3 ink;
    ${sea?'#define SEA_FABRIC':''}
    ${shading[kind]}
    ink*=mix(.83+.22*irisSky,irisKey,.42+.51*band);
    outgoingLight=max(ink,vec3(0.));
    #include <opaque_fragment>
   `);
 };
 mat.needsUpdate=true;
}

// Resolve in linear light. Measure silhouette and depth discontinuities in
// screen pixels and keep the canvas alpha premultiplied for Electron.
const finish=`
 varying vec2 st;
 uniform sampler2D colorMap,depthMap;
 uniform vec2 pixel,rangeZ;
 uniform float thickness,irisFocus,irisAperture,irisExposure;
 float zAt(vec2 uv){
  float z=texture2D(depthMap,uv).x;
  return rangeZ.x*rangeZ.y/(rangeZ.y-z*(rangeZ.y-rangeZ.x));
 }
 void main(){
  vec4 c=texture2D(colorMap,st);
  if(c.a<.001){gl_FragColor=vec4(0.);return;}
  vec3 rgb=c.rgb/c.a;
  float d=zAt(st);
  float blur=clamp(max(0.,abs(d-irisFocus)-.055)/max(.1,d)*irisAperture,0.,1.);
  if(blur>.02&&irisAperture>0.){
   vec4 samples=c;
   for(int j=0;j<12;j++){
    float a=float(j)*2.39996;
    vec2 uv=st+vec2(cos(a),sin(a))*sqrt((float(j)+.5)/12.)*pixel*blur*6.;
    float z=zAt(uv);
    samples+=texture2D(colorMap,uv)*smoothstep(-.11,-.02,z-d);
   }
   rgb=mix(rgb,samples.rgb/max(.001,samples.a),smoothstep(.02,.44,blur));
  }
  vec2 radius=pixel*thickness*clamp(1.46-.20*d,.68,1.25);
  float line=0.;
  vec3 bloom=vec3(0.);
  vec4 sum=vec4(0.);
  for(int i=0;i<4;i++){
   vec2 delta=i==0?vec2(1,0):i==1?vec2(-1,0):i==2?vec2(0,1):vec2(0,-1);
   vec2 tap=st+radius*delta;
   vec4 s=texture2D(colorMap,tap);
   float diff=(zAt(tap)-d)/max(d,.1);
   line=max(line,max(smoothstep(.019,.087,diff)*.59,c.a-s.a));
   sum+=texture2D(colorMap,st+pixel*delta);
   bloom+=max(texture2D(colorMap,st+pixel*delta*2.).rgb-.84,vec3(0.));
  }
  float contrast=length(sum.rgb-max(.001,sum.a)*rgb);
  // Subpixel smoothing for fine chains and strands, without blurring the alpha edge.
  rgb=mix(rgb,sum.rgb/max(.001,sum.a),.145*smoothstep(.24,1.7,contrast));
  rgb+=bloom*.033;
  rgb=mix(rgb,vec3(.025,.017,.054),.41*line*step(.001,thickness));
  rgb*=irisExposure;
  vec3 over=max(rgb-.67,vec3(0.));
  rgb=min(rgb,vec3(.67))+.33*(1.-exp(-over/.33));
  gl_FragColor=vec4(max(rgb,vec3(0.)),c.a);
  #include <colorspace_fragment>
  gl_FragColor.rgb*=gl_FragColor.a;
 }
`;
const vector=()=>({value:new T.Vector3()});
export class StudioLight{
 constructor(renderer,model,nodes,id,quality){
  this.uniforms={irisSun:vector(),irisSky:vector(),irisKey:vector(),irisLocal:vector(),irisTime:{value:0},irisBlush:{value:0},irisMicro:{value:new T.Vector4()},irisConvergence:{value:0}};
  this.head=nodes[model.userData.anchors.head];
  this.focusPoint=new T.Vector3();
  this.toBind=new T.Matrix4();
  this.matrix=new T.Matrix4();
  const seen=new Set();
  model.traverse(o=>{
   if(!o.isMesh)return;
   if(o.skeleton&&/Face/.test(o.name)){
    const i=o.skeleton.bones.indexOf(this.head);
    if(i>=0)this.toBind.multiplyMatrices(o.skeleton.boneInverses[i],o.bindMatrix);
   }
   for(const mat of [].concat(o.material)){
    if(seen.has(mat)||mat.userData.family!=='character'||!mat.isMeshStandardMaterial)continue;
    apply(mat,id.endsWith('9271'),this.uniforms,o.geometry,o.morphTargetDictionary);seen.add(mat);
   }
  });
  const float=renderer.extensions.has('EXT_color_buffer_float')&&renderer.extensions.has('EXT_float_blend');
  this.target=new T.WebGLRenderTarget(1,1,{
   type:float?T.HalfFloatType:T.UnsignedByteType,
   samples:Math.min(quality==='high'?4:2,renderer.capabilities.maxSamples),
   depthTexture:new T.DepthTexture(1,1,T.UnsignedIntType)
  });
  this.size=new T.Vector2();
  this.clear=new T.Color();
  this.scene=new T.Scene();this.camera=new T.OrthographicCamera(-1,1,1,-1,0,2);
  this.post=new T.ShaderMaterial({uniforms:{
   colorMap:{value:this.target.texture},depthMap:{value:this.target.depthTexture},
   pixel:{value:new T.Vector2()},rangeZ:{value:new T.Vector2()},thickness:{value:1},irisAperture:{value:0},irisExposure:{value:1},irisFocus:{value:2}
  },depthTest:false,depthWrite:false,blending:T.NoBlending,
   vertexShader:'varying vec2 st; void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}',
   fragmentShader:finish});
  this.quad=new T.Mesh(new T.PlaneGeometry(2,2),this.post);
  this.quad.frustumCulled=false;this.scene.add(this.quad);
 }
 render(renderer,scene,camera,mode,time,lens={}){
  const u=this.uniforms;
  const [sun,key,sky]=lights[lightAt(mode,new Date().getHours())]??lights.daylight;
  u.irisSun.value.fromArray(sun).applyAxisAngle(T.Object3D.DEFAULT_UP,lens.angle??0).normalize();
  u.irisKey.value.fromArray(key);u.irisSky.value.fromArray(sky);
  u.irisTime.value=time;
  this.head.updateWorldMatrix(true,false);
  this.matrix.multiplyMatrices(this.head.matrixWorld,this.toBind).invert();
  u.irisLocal.value.copy(u.irisSun.value).transformDirection(this.matrix);
  renderer.getDrawingBufferSize(this.size);
  if(!this.size.x||!this.size.y)return;
  this.target.setSize(this.size.x,this.size.y);
  const post=this.post.uniforms;
  post.pixel.value.set(1/this.size.x,1/this.size.y);
  post.rangeZ.value.set(camera.near,camera.far);
  post.thickness.value=.90*Math.min(renderer.getPixelRatio(),3)*(lens.width??1);
  camera.updateMatrixWorld();
  this.head.getWorldPosition(this.focusPoint).applyMatrix4(camera.matrixWorldInverse);
  post.irisFocus.value=Math.max(.1,-this.focusPoint.z-.065+(lens.focusOffset??0));
  post.irisAperture.value=lens.aperture??0;
  post.irisExposure.value=lens.exposure??1;
  const alpha=renderer.getClearAlpha(),output=renderer.getRenderTarget();
  renderer.getClearColor(this.clear);
  try{
   renderer.setRenderTarget(this.target);
   renderer.setClearColor(0,0);
   renderer.render(scene,camera);
   this.draws=renderer.info.render.calls;
  }finally{
   renderer.setRenderTarget(output);
   renderer.setClearColor(this.clear,alpha);
  }
  renderer.render(this.scene,this.camera);
 }
 dispose(){this.target.dispose();this.post.dispose();this.quad.geometry.dispose();}
}
