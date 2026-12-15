import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

let readings;
function dictionary(){
 if(readings)return readings;
 const root=process.env.IRIS_GPT_SOVITS_ROOT?pathToFileURL(path.join(process.env.IRIS_GPT_SOVITS_ROOT,'GPT_SoVITS/text/G2PWModel')+path.sep):new URL('../../../GPT_SoVITS/text/G2PWModel/',import.meta.url);
 try{
  const load=file=>JSON.parse(fs.readFileSync(new URL(file,root),'utf8'));
  const chars=load('char_bopomofo_dict.json'),pinyin=load('bopomofo_to_pinyin_wo_tune_dict.json');
  readings=new Map(Object.entries(chars).map(([c,v])=>[c,pinyin[v[0]?.replace(/\d/g,'')]]));
 }catch{readings=new Map();}
 return readings;
}

const common={'你好':'ni hao','音乐':'yin yue','快乐':'kuai le','长大':'zhang da','银行':'yin hang','行走':'xing zou','重新':'chong xin','重复':'chong fu','觉得':'jue de','睡觉':'shui jiao','还有':'hai you','还给':'huan gei','了解':'liao jie','什么':'shen me','喜欢':'xi huan'};
const digits='ling yi er san si wu liu qi ba jiu'.split(' ');
export function speechUnits(text){
 const dict=dictionary(),result=[];
 const chars=Array.from(String(text).slice(0,600));
 for(let i=0;i<chars.length;i++){
  const c=chars[i],pair=common[c+chars[i+1]];
  if(pair){result.push(...pair.split(' '));i++;continue;}
  if(/[，。！？、…：；,.!?:;\n]/.test(c)){
   if(result.length&&result.at(-1)!=='|')result.push('|');
  }else if(/\p{Script=Han}/u.test(c))result.push(dict.get(c)||'?');
  else if(/\d/.test(c))result.push(digits[Number(c)]);
  else if(/[a-z]/i.test(c)){
   let word=c;while(i+1<chars.length&&/[a-z]/i.test(chars[i+1]))word+=chars[++i];
   result.push(...(word.match(/[aeiouy]+/gi)??['?']).map(()=>'?'));
  }
 }
 return result;
}
