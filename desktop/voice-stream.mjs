// Schedule decoded chunks on one audio clock. A gap in delivery leaves the
// mouth at rest until the next actual playback time.
import {makeLipTrack} from './lip-sync.mjs';

export class VoiceStream {
 constructor(context,volume,lip){
  this.context=context;
  this.gain=context.createGain();
  this.gain.connect(context.destination);
  this.volume=volume;
  this.lip=lip;
  this.end=0;this.paused=false;this.ended=false;
  this.sources=new Set();this.tracks=[];
  this.pending=context.resume();
  this.pending.catch(()=>{});
 }
 set volume(value){this.gain.gain.value=value;}
 get currentTime(){return this.context.currentTime;}
 at(t){
  const track=this.tracks.find(x=>t>=x.start&&t<x.stop);
  return track?.lip?.at(t-track.start)??{};
 }
 append(bytes){
  this.pending=this.pending.then(async()=>{
   if(this.paused)return;
   const audio=await this.context.decodeAudioData(bytes.slice().buffer);
   if(this.paused)return;
   const source=this.context.createBufferSource();
   source.buffer=audio;source.connect(this.gain);
   const start=Math.max(this.currentTime+.025,this.end);
   this.end=start+audio.duration;
   if(this.lip)this.tracks.push({start,stop:this.end,lip:makeLipTrack(bytes)});
   this.sources.add(source);
   source.onended=()=>{
    this.sources.delete(source);source.disconnect();
    this.finishIfReady();
   };
   source.start(start);
   this.onstart?.();this.onstart=null;
  });
  this.pending.catch(()=>{});
 }
 async seal(){
  await this.pending;
  if(!this.end&&!this.paused)throw Error('未收到语音分段');
  this.sealed=true;this.finishIfReady();
 }
 finishIfReady(){
  if(this.sealed&&!this.sources.size&&!this.paused&&!this.ended){
   this.ended=true;this.onended?.();
  }
 }
 pause(){
  this.paused=true;
  for(const s of this.sources){s.onended=null;s.stop();s.disconnect();}
  this.sources.clear();this.tracks=[];this.gain.disconnect();
 }
}
