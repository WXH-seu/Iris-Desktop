// Build two local variants without reordering glTF nodes or changing the source GLBs.
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import * as T from 'three';
const root=fileURLToPath(new URL('../assets/',import.meta.url));
const types={5126:Float32Array,5125:Uint32Array,5123:Uint16Array,5121:Uint8Array};
function variant(id){
 const path=root+id+'/',sea=id.endsWith('9271');
 const source=fs.readFileSync(path+'base.glb'),start=28+source.readUInt32LE(12);
 const g=JSON.parse(source.toString('utf8',20,start-8));
 const catalog=JSON.parse(fs.readFileSync(root+'catalog.json'));
 const expected=catalog.find(e=>e.id===id).files.find(f=>f.file==='base.glb').sha256;
 assert.equal(createHash('sha256').update(source).digest('hex'),expected);
 const chunks=[source.subarray(start)];
 let size=chunks[0].length;
 const report={id,sha256:expected,changes:[],before:0,after:0};
 const tris=()=>g.meshes.reduce((n,m)=>n+m.primitives.reduce((s,p)=>s+g.accessors[p.indices].count/3,0),0);
 report.before=tris();
 function read(i){
  const a=g.accessors[i],d=Number(a.type.at(-1))||1,C=types[a.componentType];
  function view(ref,Type,count){
   const v=g.bufferViews[ref.bufferView];assert(!v.byteStride);
   return new Type(source.buffer,source.byteOffset+start+(v.byteOffset??0)+(ref.byteOffset??0),count);
  }
  const data=a.bufferView==null?new C(a.count*d):view(a,C,a.count*d);
  if(a.sparse){
   const s=a.sparse,indices=view(s.indices,types[s.indices.componentType],s.count),values=view(s.values,C,s.count*d);
   for(let j=0;j<s.count;j++)data.set(values.subarray(j*d,j*d+d),indices[j]*d);
  }
  return {data,d};
 }
 function write(data,d,bounds=false){
  const componentType=Number(Object.keys(types).find(t=>data instanceof types[t]));
  const count=data.length/d;assert(Number.isInteger(count)&&componentType);
  const a={componentType,type:d===1?'SCALAR':'VEC'+d,count,bufferView:g.bufferViews.length};
  g.bufferViews.push({buffer:0,byteOffset:size,byteLength:data.byteLength});
  chunks.push(Buffer.from(data.buffer,data.byteOffset,data.byteLength));size+=data.byteLength;
  if(size%4){const pad=4-size%4;chunks.push(Buffer.alloc(pad));size+=pad;}
  if(bounds){a.min=Array(d).fill(Infinity);a.max=Array(d).fill(-Infinity);}
  for(let i=0;i<data.length;i++){
   if(!Number.isFinite(data[i]))throw Error('Invalid coordinate');
   if(bounds){a.min[i%d]=Math.min(a.min[i%d],data[i]);a.max[i%d]=Math.max(a.max[i%d],data[i]);}
  }
  return g.accessors.push(a)-1;
 }
 // Curved edge samples from endpoint tangent planes. Leave split UV seams,
 // hard boundaries and very narrow slivers on their original chord.
 function refine(p,name,limit){
  const attrs=Object.fromEntries(Object.entries(p.attributes).map(([k,i])=>[k,read(i)]));
  const pos=attrs.POSITION.data,norm=attrs.NORMAL.data,indices=read(p.indices).data;
  const count=pos.length/3,edges=[],ids=new Map(),out=new Uint32Array(indices.length*4);
  function edge(a,b,c){
   if(a>b)[a,b]=[b,a];
   const key=a*count+b;
   let e=ids.get(key);
   if(!e){e={a,b,index:count+edges.length,faces:0,height:Infinity};edges.push(e);ids.set(key,e);}
   e.faces++;
   const ax=pos[a*3],ay=pos[a*3+1],az=pos[a*3+2];
   const x=pos[b*3]-ax,y=pos[b*3+1]-ay,z=pos[b*3+2]-az;
   const u=pos[c*3]-ax,v=pos[c*3+1]-ay,w=pos[c*3+2]-az;
   e.height=Math.min(e.height,Math.hypot(y*w-z*v,z*u-x*w,x*v-y*u)/(Math.hypot(x,y,z)||1));
   return e.index;
  }
  for(let i=0;i<indices.length;i+=3){
   const a=indices[i],b=indices[i+1],c=indices[i+2],ab=edge(a,b,c),bc=edge(b,c,a),ca=edge(c,a,b);
   out.set([a,ab,ca,ab,b,bc,ca,bc,c,ab,bc,ca],4*i);
  }
  const total=count+edges.length;
  function interpolate({data,d},key){
   const result=new data.constructor(total*d);result.set(data);
   for(const {a,b,index} of edges){
    const o=index*d;
    for(let k=0;k<d;k++)result[o+k]=(data[a*d+k]+data[b*d+k])*.5;
    if(key==='TANGENT')result[o+3]=data[a*d+3];
    if(key==='NORMAL'||key==='TANGENT'||key==='_PGRSMOOTHNORMAL'){
     const l=Math.hypot(result[o],result[o+1],result[o+2]);
     for(let k=0;k<3;k++)result[o+k]=l>1e-6?result[o+k]/l:data[a*d+k];
    }
   }
   return result;
  }
  const newPos=interpolate(attrs.POSITION),weights=new Float32Array(total*4),joints=new Uint16Array(total*4);
  weights.set(attrs.WEIGHTS_0.data);joints.set(attrs.JOINTS_0.data);
  let curved=0,peak=0;
  const v=new T.Vector3(),na=new T.Vector3(),nb=new T.Vector3(),delta=new T.Vector3();
  for(const {a,b,index,faces,height} of edges){
   const sum=new Map();
   for(const i of [a,b])for(let k=i*4;k<i*4+4;k++)if(weights[k]>0)sum.set(joints[k],(sum.get(joints[k])||0)+weights[k]);
   const four=[...sum].sort((x,y)=>y[1]-x[1]||x[0]-y[0]).slice(0,4);
   const mass=four.reduce((s,t)=>s+t[1],0);assert(mass>0);
   four.forEach(([j,w],k)=>{joints[index*4+k]=j;weights[index*4+k]=w/mass;});
   if(faces!==2||height<.00008)continue;
   v.fromArray(pos,b*3).sub(delta.fromArray(pos,a*3));
   na.fromArray(norm,a*3);nb.fromArray(norm,b*3);
   if(na.dot(nb)<.55)continue;
   delta.copy(nb).multiplyScalar(v.dot(nb)).addScaledVector(na,-v.dot(na)).multiplyScalar(.125);
   delta.clampLength(0,Math.min(limit,height*.12,v.length()*.075));
   if(delta.length()>1e-6){curved++;peak=Math.max(peak,delta.length());delta.add(v.fromArray(newPos,index*3)).toArray(newPos,index*3);}
  }
  for(const [k,attr] of Object.entries(attrs)){
   const data=({POSITION:newPos,WEIGHTS_0:weights,JOINTS_0:joints})[k]??interpolate(attr,k);
   p.attributes[k]=write(data,attr.d,k==='POSITION');
  }
  for(const target of p.targets??[])for(const [k,i] of Object.entries(target)){
   const attr=read(i);target[k]=write(interpolate(attr),attr.d,k==='POSITION');
  }
  p.indices=write(total>65535?out:new Uint16Array(out),1);
  report.changes.push({name,vertices:total,curved,peakMM:+(peak*1000).toFixed(3)});
 }
 const originalClasp={...g.meshes.find(m=>m.name.endsWith(sea?'MetalVC':'JewelryVC')).primitives[0].attributes};
 for(const mesh of g.meshes){
  const key=mesh.name.slice(18,-2);
  const cap={Face:.23,Hair01:.55,Hair02:.95,Body:.45,Cloth:.75,Cloth02:.85,Down:.75,Upper:.55,Alpha01:.4,Alpha02:.55,Alpha03:.8,Alpha06:.8,Hua:.4,Jewelry:.25,Metal:.22}[key];
  if(cap)for(const p of mesh.primitives)refine(p,key,cap/1000);
 }
 // Copy the animated garment attachment at the closest original clasp vertex.
 const clasp=g.nodes.find(n=>n.mesh!=null&&n.name.endsWith(sea?'Metal':'Jewelry'));
 const claspAttr=originalClasp;
 const anchor=sea?[0,131,1254]:[0,164,1256];
 const xyz=read(claspAttr.POSITION).data;
 let closest=0,distance=Infinity;
 for(let i=0;i<xyz.length/3;i++){
  const d=Math.hypot(xyz[i*3]*1000-anchor[0],xyz[i*3+1]*1000+anchor[1],xyz[i*3+2]*1000+anchor[2]);
  if(d<distance){distance=d;closest=i;}
 }
 assert(distance<6);
 const attachment=key=>read(claspAttr[key]).data.slice(4*closest,4*closest+4);
 const pinJoints=attachment('JOINTS_0'),pinWeights=attachment('WEIGHTS_0');
 // Millimetre-scale ornaments and fine locks in the bind space of Hair01.
 const hair=g.nodes.find(n=>n.name.endsWith('Hair01')&&n.mesh!=null);
 const joint=g.skins[hair.skin].joints.indexOf(g.scenes[0].extras.anchors.head);
 assert(joint>=0);
 const point=(x,depth,height)=>new T.Vector3(x,-depth,-height).multiplyScalar(.001);
 const groups=new Map();let pin=false;
 function part(name,color,geo){
  if(pin)name='Clasp_'+name;
  if(!groups.has(name))groups.set(name,{color,vertices:[],normals:[],indices:[]});
  const batch=groups.get(name),base=batch.vertices.length/3;
  batch.vertices.push(...geo.attributes.position.array);
  batch.normals.push(...geo.attributes.normal.array);
  const ii=geo.index?.array??Array.from({length:geo.attributes.position.count},(_,i)=>i);
  for(const i of ii)batch.indices.push(i+base);
 }
 function bead(name,color,xyz,scale,cut=false){
  const geo=cut?new T.OctahedronGeometry(1,0):new T.SphereGeometry(1,12,8);
  geo.scale(...scale.map(s=>s*.001)).translate(...point(...xyz).toArray());part(name,color,geo);
 }
 const pearl=sea?0xc1edff:0xffe2ee,metal=sea?0xefce9e:0xf8ba95;
 function thread(pts,width){
  const path=new T.CatmullRomCurve3(pts.map(p=>point(...p)));
  part('Filigree',metal,new T.TubeGeometry(path,24,width*.001,6,false));
 }
 // A bezel and fine pearl chain for the sea variant, a five petal
 // enamel blossom and pearl ends for the ceremonial headdress.
 if(sea){
  thread([[0,112,1603],[5,114,1597],[0,115,1590],[-5,114,1597],[0,112,1603]],.52);
  bead('Lagoon',0x499fe7,[0,115,1597],[4.3,2.7,6],true);
  bead('Pearl',pearl,[0,115,1589],[1.3,1.3,1.8]);
  for(const s of [-1,1]){
   thread([[0,112,1604],[12*s,112,1602],[25*s,108,1601],[39*s,101,1599],[52*s,88,1596],[59*s,78,1594]],.33);
   for(const [x,d,h] of [[12,112,1602],[25,108,1601],[39,101,1599]])bead('Pearl',pearl,[s*x,d,h],[1,1,1.15]);
  }
 }else{
  for(let i=0;i<5;i++){
   const a=i*2*Math.PI/5;
   const petal=new T.SphereGeometry(1,12,8).scale(.0024,.00125,.0037).rotateY(-a);
   part('Blossom',i===0?0xf9b6d7:0xffdbea,petal.translate(...point(4*Math.sin(a),113,1599+4*Math.cos(a)).toArray()));
  }
  bead('Filigree',metal,[0,115,1599],[2.6,1.2,2.6]);
  bead('Pearl',pearl,[0,116,1599],[1.6,1.4,1.6]);
  for(let i=-2;i<=2;i++){
   const x=i*3.1,h=1568+Math.abs(i)*3.2;
   thread([[x*.64,114,1594],[x,116,1586],[x,117,h]],.26);
   bead('Pearl',pearl,[x,117,h],[.95,.95,1.45]);
  }
 }
 function lock(points,width){
  const curve=new T.CatmullRomCurve3(points.map(p=>point(...p)));
  const tube=new T.TubeGeometry(curve,32,width*.001,6,false),p=tube.attributes.position;
  for(let i=0;i<=32;i++){
   const t=i/32,center=curve.getPointAt(t),r=.015+.985*Math.pow(Math.sin(Math.PI*t),.65)*(1-.4*t);
   for(let k=0;k<7;k++){
    const j=i*7+k,pt=new T.Vector3().fromBufferAttribute(p,j).lerp(center,1-r);
    p.setXYZ(j,pt.x,pt.y,pt.z);
   }
  }
  part('Wisps',sea?0x282b43:0x302b42,tube);
 }
 for(const side of [-1,1]){
  for(const [i,w] of [[0,1.05],[1,.56],[2,.39]]){
   const x=side*(i*2.3),d=sea?0:-9;
   lock([[side*44+x,85,1600],[side*53+x,95+d,1559],[side*51+x,96+d,1516],[side*48+x,92+d,1493],[side*(41+i*1.7),83+d,1479-i*3]],w);
   lock([[side*18+x,98,1602],[side*24+x,111,1575],[side*21+x,115,1555],[side*(11+i*3),112,1533+i*2]],w*.77);
  }
 }
 pin=true;
 const [,depth,h]=anchor;
 if(sea){
  thread([[0,depth+1,h+12],[8,depth+2,h],[0,depth+1,h-12],[-8,depth+2,h],[0,depth+1,h+12]],.82);
  bead('Sapphire',0x326abf,[0,depth+3,h],[6.5,4,10],true);
  for(const x of [-9,9])bead('Pearl',pearl,[x,depth+2,h],[1.7,1.7,1.7]);
 }else{
  for(let i=0;i<5;i++){
   const a=i*2*Math.PI/5;
   const petal=new T.SphereGeometry(1,12,8).scale(.0039,.0019,.006).rotateY(-a);
   part('Enamel',0xf6b2d2,petal.translate(...point(6*Math.sin(a),depth+2,h+6*Math.cos(a)).toArray()));
   bead('Gold',metal,[4*Math.sin(a),depth+4,h+4*Math.cos(a)],[.85,.85,.85]);
  }
  bead('Pearl',pearl,[0,depth+4,h],[3.1,2.6,3.1]);
 }
 for(const [name,{color,vertices,normals,indices}] of groups){
  const len=vertices.length/3,weights=new Float32Array(len*4),joints=new Uint16Array(len*4);
  const garment=name.startsWith('Clasp_');
  for(let i=0;i<len;i++){
   if(garment){joints.set(pinJoints,4*i);weights.set(pinWeights,4*i);}
   else{joints[i*4]=joint;weights[i*4]=1;}
  }
  const label='Iris_'+name;
  const material=g.materials.push({name:label,extras:{family:'character'},doubleSided:true,
   pbrMetallicRoughness:{baseColorFactor:[...new T.Color(color).toArray(),1],metallicFactor:name==='Filigree'?.72:0,roughnessFactor:name==='Wisps'?.57:.27}})-1;
  assert(len<65536);
  const attributes={POSITION:write(new Float32Array(vertices),3,true),NORMAL:write(new Float32Array(normals),3),JOINTS_0:write(joints,4),WEIGHTS_0:write(weights,4)};
  const mesh=g.meshes.push({name:label,primitives:[{attributes,material,indices:write(new Uint16Array(indices),1)}]})-1;
  g.nodes[0].children.push(g.nodes.push({name:label,skin:garment?clasp.skin:hair.skin,mesh})-1);
 }
 report.after=tris();report.details=[...groups.keys()];
 g.buffers[0].byteLength=size;
 const json=Buffer.from(JSON.stringify(g)),padded=(json.length+3)&~3;
 const header=Buffer.alloc(20+padded+8,32);
 header.write('glTF');header.writeUInt32LE(2,4);header.writeUInt32LE(header.length+size,8);
 header.writeUInt32LE(padded,12);header.write('JSON',16);json.copy(header,20);
 header.writeUInt32LE(size,20+padded);header.write('BIN\0',24+padded);
 fs.writeFileSync(path+'iris-hd.glb',Buffer.concat([header,...chunks]));
 fs.writeFileSync(path+'iris-hd.json',JSON.stringify(report,null,2));
 console.log(id,report.before,report.after,report.changes.reduce((n,x)=>n+x.curved,0),'curved edges');
}
for(const id of ['r5sailinnamd019271','r5sailinnamd019371'])variant(id);
