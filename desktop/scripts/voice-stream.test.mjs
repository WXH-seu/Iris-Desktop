import test from 'node:test';
import assert from 'node:assert/strict';
import {IrisBackend} from '../backend.mjs';
import {VoiceStream} from '../voice-stream.mjs';

function backend(lines){
 const b=new IrisBackend();
 b.readVoice=()=>({model:'test',voice:'test'});
 b.voiceEndpoint.post=async(v,url,body)=>{
  assert.equal(body.channel,'desktop');
  assert.equal(body.stream,true);
  return new Response(new ReadableStream({start(c){
   for(const line of lines)c.enqueue(Buffer.from(line));
   c.close();
  }}),{headers:{'content-type':'application/x-ndjson'}});
 };
 return b;
}
test('handle split JSON, coalesced frames, and explicit completion',async()=>{
 const received=[];
 const b=backend(['{"wav":"Uk','lGR1"}\n{"wav":"UklGR2"}\n{"done":true}\n']);
 assert.equal(await b.speak('你好',v=>received.push(v)),null);
 assert.deepEqual(received,['UklGR1','UklGR2']);
});
test('never accept a truncated or failed audio stream as completed',async()=>{
 for(const end of ['','{"error":"failed"}\n','{"error":"cancelled"}\n']){
  const b=backend(['{"wav":"UklGR0"}\n',end]);
  await assert.rejects(b.speak('你好',()=>{}),/不完整|中断|取消/);
 }
});
function context(){
 return {
  currentTime:0,createGain:()=>({gain:{},connect(){},disconnect(){}}),
  resume:async()=>{},decodeAudioData:async()=>({duration:1}),
  createBufferSource:()=>({connect(){},disconnect(){},start(t){this.startTime=t;},stop(){}})
 };
}
test('play first chunk before completion, schedule contiguous audio and finish once',async()=>{
 const c=context(),s=new VoiceStream(c,.7,false);
 let started=0,ended=0;
 s.onstart=()=>started++;s.onended=()=>ended++;
 s.append(new Uint8Array(2));await s.pending;
 assert.equal(started,1);
 s.append(new Uint8Array(2));await s.seal();
 const [a,b]=s.sources;assert.ok(Math.abs(b.startTime-a.startTime-1)<1e-6);
 a.onended();assert.equal(ended,0);b.onended();assert.equal(ended,1);
});
test('no late play after cancel during decode',async()=>{
 const s=new VoiceStream(context(),1,false);
 s.append(new Uint8Array(1));s.pause();await s.seal();
 assert.equal(s.sources.size,0);
});
