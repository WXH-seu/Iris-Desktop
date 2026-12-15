import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {makeLipTrack} from '../lip-sync.mjs';
import {speechUnits} from '../pronunciation.mjs';
import {cueFor,desktopExpression,labels} from '../emotion.mjs';
import {validateSettings} from '../control-server.mjs';
import {IrisBackend,sessionKey} from '../backend.mjs';
import {DshEngine} from '../../harness/engine.mjs';

const transcript='指挥官，我在。桌面上的旅程，已经开始了。';
const wav=new URL('../verification/voice-example.wav',import.meta.url);
test('local speech dictionary, context pairs and punctuation',{skip:speechUnits('指')[0]==='?'},()=>{
 assert.deepEqual(speechUnits('音乐、快乐，银行0！'),['yin','yue','|','kuai','le','|','yin','hang','ling','|']);
 assert.deepEqual(speechUnits(transcript).filter(u=>u!=='|'),'zhi hui guan wo zai zhuo mian shang de lv cheng yi jing kai shi le'.split(' '));
});
test('recorded voice keeps every syllable audible and long gaps closed',{skip:!fs.existsSync(wav)},()=>{
 const t=makeLipTrack(fs.readFileSync(wav),speechUnits(transcript));
 assert.equal(t.syllables.length,16);
 assert.ok(Math.abs(t.duration-6.62)<.01);
 for(const s of t.syllables){
  let peak=0;
  for(let j=s.start;j<s.stop;j++){
   const weights=Object.values(t.at((j+.5)/100));
   peak=Math.max(peak,...weights);
   assert.ok(weights.every(x=>x>=0&&x<=1));
  }
  assert.ok(peak>.15,s.unit+' missing');
 }
 for(const i of [-.1,.3,1.45,2.29,2.55,3.1,4.9,6.4,t.duration,Infinity])assert.deepEqual(t.at(i),{});
 assert.ok(t.at(1.03).mouth01>.6);
 assert.ok(t.at(1.76).mouth02>.5);
 assert.deepEqual(t.at(1.76),t.at(2*.88));
});
test('silent, malformed and unrecognized audio, initial consonants and rounding',()=>{
 assert.equal(makeLipTrack(Buffer.from('bad')),null);
 const b=Buffer.alloc(16044);
 b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);
 b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(8000,24);b.writeUInt32LE(16000,28);
 b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(16000,40);
 assert.deepEqual(makeLipTrack(b,['ma']).at(.5),{});
 for(let i=0;i<8000;i++)b.writeInt16LE(Math.round(18000*Math.sin(Math.PI*i/20)),44+2*i);
 for(const u of ['ma','ba','pa']){
  const t=makeLipTrack(b,[u]);
  assert.deepEqual(t.at(.1),{});assert.ok(t.at(.6).mouth01>.7);
 }
 assert.ok(makeLipTrack(b,['wu']).at(.6).mouth04>.5);
 assert.ok(makeLipTrack(b,[]).at(.6).mouth06>.3);
});
test('desktop cues stay bounded, with seven offline fallback expressions',()=>{
 const prompts=['我在。','好耶！','有点害羞','让我想想','居然！','别担心','晚安'];
 assert.deepEqual(prompts.map(s=>cueFor(s).mood),Object.keys(labels));
 assert.deepEqual(desktopExpression.parse('好呀\n[iris:joy,2,55]'),{text:'好呀',cue:{mood:'joy',intensity:1,seconds:12}});
 assert.deepEqual(desktopExpression.parse('晚安\n[iris:unknown,1,2]'),{text:'晚安'});
 assert.deepEqual(desktopExpression.parse('原文 [iris:joy,1,2] 不变'),{text:'原文 [iris:joy,1,2] 不变'});
 for(const key of ['lipSync','emotions','naturalIdle','followPointer']){
  assert.deepEqual(validateSettings({[key]:false}),{[key]:false});
  assert.throws(()=>validateSettings({[key]:'true'}));
 }
});
test('offline DSH final message carries mood separately, chat history stays clean',async t=>{
 const stateDir=fs.mkdtempSync(path.join(os.tmpdir(),'iris-expression-'));
 t.after(()=>fs.rmSync(stateDir,{recursive:true,force:true}));
 const options={stateDir,desktopExpression,memoryStore:{get:()=>({storedMessages:20,visibleMessages:10})}};
 const identity={agentId:'main',messageChannel:'webchat',sessionKey};
 const engine=new DshEngine({...options,identity});
 engine.ready=true;
 engine.harness={run:async()=>({events:[],finalResponse:'指挥官，我在。\n[iris:care,0.8,5]'})};
 const events=[],backend=new IrisBackend(e=>events.push(e),{engine:'dsh'});
 backend.dsh=engine;await backend.connect();
 await backend.send('还在吗');await backend.run?.promise;
 const final=events.at(-1).payload;
 assert.equal(final.state,'final');assert.deepEqual(final.cue,{mood:'care',intensity:.8,seconds:5});
 assert.equal(final.message.content[0].text,'指挥官，我在。');
 assert.ok(!fs.readFileSync(engine.chatPath,'utf8').includes('[iris:'));
 const other=new DshEngine({...options,identity:{...identity,sessionKey:'agent:main:elsewhere'}});
 assert.equal(other.desktopExpression,null);
});
