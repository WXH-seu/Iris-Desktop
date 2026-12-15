import {test} from 'node:test';
import assert from 'node:assert/strict';
import {VoiceEndpoint} from '../voice-endpoint.mjs';
import {IrisBackend} from '../backend.mjs';

const voice={port:9881,model:'local',voice:'sample',api_key:'fake'};
const healthy=()=>Response.json({service:'iris-voice',model:voice.model,voice:voice.voice,loaded:false});
const unavailable=()=>{throw new TypeError('fetch failed',{cause:{code:'ECONNREFUSED'}});};
const speech=(endpoint,signal=new AbortController().signal)=>endpoint.post(voice,'/v1/audio/speech',{input:'你好'},signal);

test('refused endpoint starts once for concurrent clients, then sends each request once',async()=>{
 let starts=0,posts=0,ready=false;
 const endpoint=new VoiceEndpoint({
  start:async()=>{starts++;ready=true;return {exitCode:null};},
  request:async(url,options)=>{
   if(!ready)unavailable();
   if(url.endsWith('/health')){assert.equal(options.headers,undefined);return healthy();}
   assert.equal(options.headers.Authorization,'Bearer fake');posts++;
   return new Response();
  }
 });
 await Promise.all([speech(endpoint),speech(endpoint)]);
 assert.equal(starts,1);assert.equal(posts,2);
 assert.equal(endpoint.starting.size,0);
});

test('monitor, stop and unload never auto-start a missing model service',async()=>{
 let starts=0;
 const endpoint=new VoiceEndpoint({request:unavailable,start:()=>starts++});
 assert.equal(await endpoint.probe(voice),null);
 for(const action of ['cancel','unload'])await assert.rejects(endpoint.post(voice,'/control',{action},new AbortController().signal),/未运行/);
 assert.equal(starts,0);
});

test('occupied port or mismatched model receives no authenticated request',async()=>{
 for(const status of [{service:'another-app'},{service:'iris-voice',voice:voice.voice,model:'old'}]){
  let posted=false;
  const endpoint=new VoiceEndpoint({request:async(url,opts)=>{posted=!!opts.headers;return Response.json(status);},start:()=>assert.fail('unexpected launch')});
  await assert.rejects(speech(endpoint),/端口|不一致/);
  assert.equal(posted,false);
 }
});

test('cancel during startup prevents late synthesis',async()=>{
 const abort=new AbortController();
 let started=false,posts=0;
 const endpoint=new VoiceEndpoint({
  start:async()=>{started=true;abort.abort();return {exitCode:null};},
  request:async(url,options)=>{if(options.headers)posts++;if(!started)unavailable();return healthy();}
 });
 await assert.rejects(speech(endpoint,abort.signal),{name:'AbortError'});
 assert.equal(posts,0);
});

test('no resubmission after a lost response, and server failures have useful messages',async()=>{
 let calls=0;
 const endpoint=new VoiceEndpoint({request:async url=>{
  if(url.endsWith('/health'))return healthy();
  calls++;throw new TypeError('fetch failed',{cause:{code:'ECONNRESET'}});
 }});
 await assert.rejects(speech(endpoint),/连接中断/);
 assert.equal(calls,1);
 const backend=new IrisBackend();backend.readVoice=()=>voice;
 backend.voiceEndpoint.post=async()=>new Response(null,{status:500});
 await assert.rejects(backend.speak('你好'),/模型加载或合成失败/);
 backend.voiceEndpoint.post=async()=>new Response('not audio');
 await assert.rejects(backend.speak('你好'),/WAV/);
});
