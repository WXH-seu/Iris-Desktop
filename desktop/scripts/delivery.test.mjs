import test from 'node:test';
import assert from 'node:assert/strict';
import {validateSettings} from '../control-server.mjs';
import {delivery,toneOptions,toneHint} from '../delivery.mjs';
import {shapeSpeech} from '../speech-tempo.mjs';
import {makeLipTrack} from '../lip-sync.mjs';
import {Posture} from '../pose-layer.mjs';

function tone(sr=24000,length=1,gap=false){
 const n=Math.round(sr*length),bytes=new Uint8Array(44+2*n);
 const h=new DataView(bytes.buffer);
 for(const [i,t] of [[0,'RIFF'],[8,'WAVE'],[12,'fmt '],[36,'data']])bytes.set(new TextEncoder().encode(t),i);
 for(const [i,x] of [[4,bytes.length-8],[16,16],[20,65537],[24,sr],[28,sr*2],[32,1048578],[40,n*2]])h.setUint32(i,x,true);
 for(let i=0;i<n;i++){
  const t=i/sr;
  if(!gap||t<.4||t>.6)h.setInt16(44+2*i,Math.round(27000*Math.sin(t*440*Math.PI)),true);
 }
 return bytes;
}
test('auto uses a valid chat cue, otherwise uses the local text and bounds intensity',()=>{
 const cue={mood:'joy',intensity:3,seconds:4};
 assert.equal(delivery('晚安').cue.mood,'sleepy');
 assert.equal(delivery('晚安',cue).cue.mood,'joy');
 assert.equal(delivery('晚安',cue).tempo,1.04);
 assert.equal(delivery('晚安',cue,'care').cue.mood,'care');
 assert.equal(delivery('晚安',{...cue,intensity:0}).tempo,1);
 assert.equal(delivery('别担心',{...cue,mood:'bad'}).cue.mood,'care');
 assert.match(toneHint('care'),/关心/);
});
test('validated settings include auto, original and exactly seven moods',()=>{
 assert.equal(Object.keys(toneOptions).length,9);
 for(const voiceTone of Object.keys(toneOptions))assert.deepEqual(validateSettings({voiceTone}),{voiceTone});
 for(const voiceTone of ['constructor','__proto__','other',false,['joy'],null])assert.throws(()=>validateSettings({voiceTone}));
});
test('bypass preserves bytes including noncanonical audio and very short chunks',()=>{
 const raw=tone();
 for(const m of ['calm','off','constructor'])assert.equal(shapeSpeech(raw,delivery('晚安',null,m)),raw);
 const plan=delivery('晚安');
 for(const bytes of [new Uint8Array(),raw.slice(0,-2),tone(24000,.08),new Uint8Array(200)])assert.equal(shapeSpeech(bytes,plan),bytes);
});
test('tempo and lip time change together, fundamental frequency stays stable',()=>{
 for(const sr of [8000,16000,22050,24000,32000,44100,48000]){
  const raw=tone(sr),copy=raw.slice();
  for(const m of ['sleepy','surprise','care','joy']){
   const plan=delivery('',null,m),wav=shapeSpeech(raw,plan);
   const pcm=new Int16Array(wav.buffer,44);
   const seconds=pcm.length/sr;
   assert.ok(Math.abs(seconds-1/plan.tempo)<.015);
   assert.ok(Math.abs(makeLipTrack(wav).duration-seconds)<.001);
   let cycles=0;
   for(let i=1;i<pcm.length;i++)if(pcm[i-1]<=0&&pcm[i]>0)cycles++;
   assert.ok(Math.abs(cycles/seconds-220)<2);
   assert.deepEqual(wav.slice(-4),raw.slice(-4));
   assert.deepEqual(wav.slice(44,48),raw.slice(44,48));
  }
  assert.deepEqual(raw,copy);
 }
});
test('extend interior silence only, leave stream edges and silent chunks alone',()=>{
 const plan={enabled:true,pause:60,tempo:1},raw=tone(24000,1,true);
 assert.equal(shapeSpeech(raw,plan).length,raw.length+2*1440);
 const silent=raw.slice();silent.fill(0,44);
 assert.equal(shapeSpeech(silent,plan),silent);
 const voiced=tone();
 assert.equal(shapeSpeech(voiced,plan),voiced);
});
test('mood changes speaking posture only and settles back after speech',()=>{
 const rig=new Posture([]),step=(state,tone)=>rig.step(.2,{state,speechLean:delivery('',null,tone).lean});
 step('speaking','care');const first=rig.lean;rig.reset();step('speaking','sleepy');
 assert.ok(first>rig.lean);
 for(let i=0;i<15;i++)step('idle','care');
 assert.ok(Math.abs(rig.lean)<.00001);
});
