// Time in this module is audio time, independent of the avatar playback rate.
const clamp=x=>Math.max(0,Math.min(1,x));
const fps=100;

// Decode the local GPT-SoVITS PCM WAV without opening a second audio device.
function envelope(bytes){
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 const tag=i=>String.fromCharCode(...bytes.subarray(i,i+4));
 if(tag(0)!=='RIFF'||tag(8)!=='WAVE')return;
 let format,channels,rate,stride,bits,start,length;
 for(let i=12;i+8<=bytes.length;){
  const n=v.getUint32(i+4,true),kind=tag(i);i+=8;
  if(kind==='fmt '&&n>=16&&i+16<=bytes.length){
   format=v.getUint16(i,true);channels=v.getUint16(i+2,true);
   rate=v.getUint32(i+4,true);stride=v.getUint16(i+12,true);bits=v.getUint16(i+14,true);
  }
  if(kind==='data'){start=i;length=Math.min(n,bytes.length-i);break;}
  i+=n+(n%2);
 }
 if(!length||!(rate>=8000&&rate<=192000)||channels<1||channels>8||stride!==channels*bits/8)return;
 const read=format===1&&bits===16?i=>v.getInt16(i,true)/32768:
            format===3&&bits===32?i=>v.getFloat32(i,true):null;
 if(!read)return;
 const count=Math.floor(length/stride),levels=[],noise=[];
 if(!count||count>rate*900)return;
 for(let frame=0;frame*rate/fps<count;frame++){
  const from=Math.floor(frame*rate/fps),to=Math.min(count,Math.floor((frame+1)*rate/fps));
  let energy=0,diff=0,prev=0;
  for(let j=from;j<to;j++){
   let sample=0;
   for(let ch=0;ch<channels;ch++)sample+=read(start+j*stride+ch*bits/8)/channels;
   if(!Number.isFinite(sample))return;
   energy+=sample*sample;diff+=Math.abs(sample-prev);prev=sample;
  }
  const rms=Math.sqrt(energy/(to-from));
  levels.push(rms);noise.push(diff/(to-from)/(rms+.001));
 }
 const sorted=levels.slice().sort((a,b)=>a-b);
 const ref=Math.max(.006,sorted[Math.floor(sorted.length*.94)]);
 const gate=Math.max(.0018,Math.min(.08*ref,sorted[Math.floor(sorted.length*.08)]*1.7+.018*ref));
 const amp=levels.map((x,i)=>{
  const smooth=(x*3+(levels[i-1]??x)+(levels[i+1]??x))/5;
  return Math.sqrt(clamp((smooth-gate)/ref));
 });
 return {amp,noise,duration:count/rate};
}

function shapes(unit){
 const initial=unit.match(/^(zh|ch|sh|[bpmfdtnlgkhjqxrzcswy])/i)?.[0]??'';
 const rest=unit.slice(initial.length);
 const onset=/^[bpm]$/.test(initial)?'closed':initial==='f'?'teeth':
  /^[zcsxjq]/.test(initial)?'thin':initial==='w'?'round':initial==='y'?'wide':null;
 const vowel=/a/.test(rest)?'open':/[o]/.test(rest)?'oval':/[uvü]/.test(rest)&&!/[ei]/.test(rest)?'round':
  /[i]/.test(rest)&&!rest.includes('e')?'wide':unit==='?'?'auto':'mid';
 const end=/[ai]o$|ou$|iu$/.test(rest)?'round':/[aeu]i$/.test(rest)?'wide':null;
 return {onset,vowel,end};
}
const mouth={
 closed:{},open:{mouth01:.94},mid:{mouth06:.58,mouth01:.18},oval:{mouth02:.88},
 round:{mouth04:.56,mouth02:.29},wide:{mouth05:.44,mouth03:.25},
 thin:{mouth03:.43,mouth04:.18},teeth:{mouth22:.45,mouth03:.17},auto:{mouth01:.33,mouth06:.42}
};

// Estimate syllable boundaries from valleys in the waveform. Punctuation gets
// matched to sustained pauses, then each phrase is timed independently.
function align(units,amp){
 const syllables=[];
 for(const unit of units){
  if(unit==='|'){if(syllables.length)syllables.at(-1).pause=true;continue;}
  syllables.push({...shapes(unit),unit});
 }
 const start=amp.findIndex(x=>x>.04),stop=amp.findLastIndex(x=>x>.04)+1;
 if(start<0)return [];
 if(!syllables.length||stop-start<syllables.length*3)return [{...shapes('?'),unit:'?',start,stop}];
 // Separate long quiet spans before estimating individual vowels. A faint
 // breath between two pauses should not consume a syllable of the next phrase.
 const runs=[];
 for(let i=start;i<stop;){
  while(i<stop&&amp[i]<=.04)i++;
  const left=i;
  let right=i,peak=0;
  while(i<stop&&i-right<14){
   peak=Math.max(peak,amp[i]);
   if(amp[i]>.04)right=i+1;
   i++;
  }
  if(right>left)runs.push({left,right,peak});
 }
 const voiced=runs.filter(r=>r.peak>=.35||r.right-r.left>36);
 const regions=voiced.length?voiced:runs;
 const mass=[0];
 let r=0;
 for(let i=0;i<amp.length;i++){
  if(regions[r]&&i>=regions[r].right)r++;
  const speech=regions[r]&&i>=regions[r].left;
  mass.push(mass.at(-1)+(speech ? .06+.94*Math.min(1,amp[i]*1.6):0));
 }
 const n=syllables.length,total=mass.at(-1);
 const groups=[];
 let left=regions[0].left,from=0,region=0;
 for(let i=0;i<n-1;i++){
  if(!syllables[i].pause)continue;
  let best=-1,cost=Infinity;
  for(let k=region;k<regions.length-1;k++){
   const boundary=regions[k].right;
   const miss=Math.abs(mass[boundary]*n/total-(i+1));
   const gap=regions[k+1].left-boundary;
   if(boundary-left<3*(i+1-from)||stop-regions[k+1].left<3*(n-i-1))continue;
   const score=miss-.3*Math.min(gap/50,1);
   if(miss<=Math.max(1.6,Math.min(4,n*.1))&&score<cost){cost=score;best=k;}
  }
  if(best<0)continue;
  groups.push({from,to:i+1,left,right:regions[best].right});
  region=best+1;left=regions[region].left;from=i+1;
 }
 groups.push({from,to:n,left,right:regions.at(-1).right});
 for(const {from,to,left,right} of groups){
  if(right-left<3*(to-from))return [{...shapes('?'),unit:'?',start,stop}];
  let edge=left,guess=left;
  const period=(mass[right]-mass[left])/(to-from);
  for(let i=from;i<to;i++){
   const s=syllables[i];s.start=edge;
   if(i===to-1){s.stop=right;break;}
   const expect=mass[left]+period*(i-from+1);
   while(guess<right&&mass[guess]<expect)guess++;
   const window=Math.max(3,Math.min(16,period*.47));
   const max=right-3*(to-i-1);
   let score=Infinity,best=Math.max(edge+3,Math.min(max,guess));
   for(let j=Math.max(edge+3,Math.floor(guess-window));j<=Math.min(max,guess+window);j++){
    const cost=(amp[j-1]+amp[j]+amp[j+1])/3+.35*((j-guess)/window)**2;
    if(cost<score){best=j;score=cost;}
   }
   edge=s.stop=best;
  }
 }
 return syllables;
}
export function makeLipTrack(bytes,units=[]){
 const env=envelope(bytes);if(!env)return null;
 const {amp,noise,duration}=env,syllables=align(units,amp);
 const frames=Array.from({length:amp.length},()=>({}));
 for(const s of syllables){
  let first=s.start,last=s.stop;
  while(first<last&&amp[first]===0)first++;
  while(last>first&&amp[last-1]===0)last--;
  for(let i=first;i<last;i++){
   const frac=(i-first)/Math.max(1,last-first);
   const key=s.onset&&frac<.23?s.onset:s.end&&frac>.72?s.end:
    (noise[i]>.64&&amp[i]<.38?'thin':s.vowel);
   for(const [name,v] of Object.entries(mouth[key]))frames[i][name]=v*Math.min(1,amp[i]*1.26);
  }
 }
 const smooth=frames.map((_,i)=>{
  const out={};
  for(let k=-3;k<=3;k++)for(const [name,x] of Object.entries(frames[i+k]??{}))
   out[name]=(out[name]??0)+x*(4-Math.abs(k))/16;
  return out;
 });
 return {duration,syllables,at(time){
  if(!Number.isFinite(time)||time<0||time>=duration)return {};
  return smooth[Math.floor(time*fps)]??{};
 }};
}
