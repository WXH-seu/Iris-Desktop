// Huaxu v1 data compatibility: component-major integer deltas and smallest-three quaternions.
// Independently implemented; the site's renderer/shaders are not bundled with this app.
export function unpack(track,packing){
 if(track.value)return {times:[0],values:track.value};
 const times=packing?.times;if(!times)throw Error('动作缺少时间轴');
 const count=times.length,components=track.property==='quaternion'?3:track.property==='weights'?1:3;
 if(track.deltas?.length!==count*components)throw Error('动作轨道长度不匹配');
 const samples=new Float64Array(count*components);
 for(let component=0;component<components;component++){let sum=0;for(let frame=0;frame<count;frame++){sum+=track.deltas[component*count+frame];samples[frame*components+component]=sum;}}
 if(track.property!=='quaternion')return {times,values:Float32Array.from(samples,v=>v/10**packing.valueDigits)};
 const values=new Float32Array(count*4),scale=Math.SQRT1_2/(2**(packing.rotationBits-1)-1);let dropped=3,change=0;
 for(let frame=0;frame<count;frame++){
  if(track.dropped?.[change]?.at===frame)dropped=track.dropped[change++].component;
  let total=0,cursor=0;const q=[0,0,0,0];for(let axis=0;axis<4;axis++)if(axis!==dropped){q[axis]=samples[frame*3+cursor++]*scale;total+=q[axis]**2;}q[dropped]=Math.sqrt(Math.max(0,1-total));
  const dot=frame?q.reduce((s,v,a)=>s+v*values[(frame-1)*4+a],0):1;for(let axis=0;axis<4;axis++)values[frame*4+axis]=q[axis]*(dot<0?-1:1);
 }return {times,values};
}
