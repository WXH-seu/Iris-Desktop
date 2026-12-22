// Waveform similarity overlap-add. Align on the original waveform instead of
// resampling. The first and last samples of every network chunk stay intact.
function stretch(x,sr,tempo){
 if(tempo===1||x.length<sr*.16)return x;
 const hop=Math.round(sr*.024),overlap=Math.round(sr*.016),radius=Math.round(sr*.006);
 const stride=Math.max(1,Math.round(sr/5000));
 const out=new Int16Array(Math.ceil(x.length/tempo)+hop*3);
 out.set(x.subarray(0,hop+overlap));
 let to=hop,continuation=hop;
 for(;;to+=hop){
  const center=Math.round(to*tempo);
  const final=center+radius+hop+overlap>=x.length;
  let best=center,top=-Infinity;
  // A coarse search followed by a sample-accurate search around the best lag.
  for(const step of [stride,1]){
   const span=step===1&&stride!==1?stride:radius;
   const lo=best-span,hi=best+span;
   for(let p=lo;p<=hi;p+=step){
    if(p<0||p+overlap>x.length)continue;
    let cross=0,energy=1;
    for(let j=0;j<overlap;j+=stride){
     const a=out[to+j],b=x[p+j];
     cross+=a*b;energy+=a*a+b*b;
    }
    const score=2*cross/energy-.045*Math.abs(p-center)/radius;
    if(score>top){top=score;best=p;}
   }
   if(stride===1)break;
  }
  // When the alignment is poor (a consonant or onset), keep the
  // original transient and catch up at the next periodic vowel.
  if(top<.72&&Math.abs(center-continuation)<radius&&continuation+overlap+hop<=x.length){
   best=continuation;
  }
  continuation=best+hop;
  for(let j=0;j<overlap;j++){
   const t=j/(overlap-1),mix=t*t*(3-2*t);
   out[to+j]=Math.round(out[to+j]*(1-mix)+x[best+j]*mix);
  }
  out.set(x.subarray(best+overlap,final?x.length:best+overlap+hop),to+overlap);
  if(final)return out.subarray(0,to+x.length-best);
 }
}

// Extend only quiet interiors of existing breaths. Never add leading/trailing
// silence or a fixed delay between stream chunks.
function breathe(x,sr,ms){
 if(!ms)return x;
 const frame=Math.round(sr*.01),extra=Math.round(sr*ms/1000),cuts=[];
 let start=0;
 for(let i=0;i+frame<=x.length;i+=frame){
  let sum=0;
  for(let j=i;j<i+frame;j++)sum+=x[j]*x[j];
  if(sum/frame<90*90)continue;
  const gap=i-start;
  if(start>0&&gap>=sr*.10&&gap<=sr*.48&&start-(cuts.at(-1)??-sr)>sr*.42){
   cuts.push(start+(gap>>1));
  }
  start=i+frame;
 }
 if(!cuts.length)return x;
 const out=new Int16Array(x.length+extra*cuts.length);
 let prev=0,offset=0;
 for(const cut of cuts){
  out.set(x.subarray(prev,cut),prev+offset);
  prev=cut;offset+=extra;
 }
 out.set(x.subarray(prev),prev+offset);
 for(let i=0;i<cuts.length;i++){
  const at=cuts[i]+i*extra;
  for(let j=0;j<frame;j++){
   out[at-1-j]*=j/frame;
   out[at+extra+j]*=j/frame;
  }
 }
 return out;
}

export function shapeSpeech(bytes,plan){
 if(!plan?.enabled||(plan.tempo===1&&!plan.pause))return bytes;
 if(!(plan.tempo>=.89&&plan.tempo<=1.1&&plan.pause>=0&&plan.pause<=110))return bytes;
 // Only process the service's canonical mono PCM16 WAV. Other formats keep
 // their original timing, headers and metadata.
 if(bytes.length<44||bytes.byteOffset%2)return bytes;
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 const u=i=>v.getUint32(i,true),sr=u(24);
 if(u(0)!==0x46464952||u(8)!==0x45564157||u(12)!==0x20746d66||u(16)!==16||
    u(20)!==0x00010001||u(32)!==0x00100002||u(36)!==0x61746164||sr<8000||sr>48000||
    u(40)!==bytes.length-44||u(40)%2||u(40)>sr*600)return bytes;
 const pcm=new Int16Array(bytes.buffer,bytes.byteOffset+44,u(40)/2);
 const result=breathe(stretch(pcm,sr,plan.tempo),sr,plan.pause);
 if(result===pcm)return bytes;
 const out=new Uint8Array(44+result.byteLength);
 out.set(bytes.subarray(0,44));out.set(new Uint8Array(result.buffer,result.byteOffset,result.byteLength),44);
 const header=new DataView(out.buffer);
 header.setUint32(4,out.length-8,true);header.setUint32(40,out.length-44,true);
 return out;
}
