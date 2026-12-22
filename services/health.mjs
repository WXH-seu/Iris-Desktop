import fs from 'node:fs';
import {isBootstrapRole} from '../harness/persona.mjs';
import path from 'node:path';
import os from 'node:os';
import {home,readJson,resolvePaths,settings} from '../core/environment.mjs';

export function inspect({workspace,base=home,paths=resolvePaths(),cfg=settings(),voice,pet,gateway,qq}={}){
 const rows=[];
 const live=!!voice;
 voice??={};pet??={};
 const check=(name,ok,detail,fix)=>rows.push({name,ok:ok??null,note:ok?detail:fix});
 const has=p=>typeof p==='string'&&fs.existsSync(p);
 const at=(...args)=>path.join(base,...args);
 if(workspace){
  try{check('聊天角色',!isBootstrapRole(workspace),'已读取自定义角色设定','当前为初始模板或角色文件缺失，请核对角色编辑与 OpenClaw 工作区');}
  catch{check('聊天角色',false,'','无法读取角色目录，请检查 OpenClaw 工作区');}
 }
 check('Python',has(paths.python),'已发现解释器','请选择 GPTSoVits 环境的 python.exe');
 check('GPT-SoVITS',has(path.join(paths.gpt,'GPT_SoVITS/TTS_infer_pack/TTS.py')),'推理模块就绪','请选择包含 GPT_SoVITS 的目录');
 try{
  const v=readJson(at('voice.json')),c=v.tts.custom;
  const missing=['t2s_weights_path','vits_weights_path','bert_base_path','cnhuhbert_base_path','reference_audio'].filter(k=>{
   const p=k==='reference_audio'?v[k]:c[k];return !p||!has(path.resolve(paths.gpt,p));
  });
  check('语音资源',!missing.length&&!!v.reference_text,'配套文件齐全','缺少 '+(missing.join('、')||'参考转写'));
  check('语音凭据',!!(v.api_key||v.credential_id),v.credential_id?'Windows 凭据':'本机文件','请设置密钥');
 }catch{check('语音资源',false,'','请检查 voice.json 和 tts.custom');}
 if(live)check('语音服务',!!voice.ready,voice.loaded?'模型驻留':'按需加载',voice.error?.includes('端口')?'端口被占用，请核对运行服务':voice.error?.includes('不一致')?'运行模型不匹配，请重启语音服务':voice.error?'配置或连接异常，请在语音中心检查':'未启动，可在语音中心预热');
 try{
  const items=readJson(path.join(paths.assets,'catalog.json'));
  const usable=items.filter(e=>/^[a-z0-9_-]+$/i.test(e.id)&&['manifest.json','base.glb'].every(f=>has(path.join(paths.assets,e.id,f))));
  check('角色资源',!!items.length&&usable.length===items.length,usable.length+' 套形象可用','请补齐 GLB 和清单');
 }catch{check('角色资源',false,'','请选择含 catalog.json 的 assets 文件夹');}
 if(live)check('桌宠渲染',!!pet.ready,(pet.measuredFps??0)+' FPS · '+(pet.budgetLabel||'手动'),pet.running?'正在准备或加载失败':'桌宠未启动');
 if(live)check('OpenClaw',gateway,'本地端口可达','请检查本地网关');
 if(live)check('QQ',qq,'已连接','未连接或未配置');
 for(const [key,label,dir] of [['pgr','战双查询','pgr-plugin'],['harness','DSH','harness/openclaw-plugin']]){
  check(label,cfg[key]?has(at(dir,'openclaw.plugin.json')):null,'桌面入口已启用',cfg[key]?'缺少插件清单':'桌面入口已停用');
 }
 return rows;
}
export async function memoryCheck(){
 const file=path.join(os.homedir(),'.openclaw/state/iris-pgr/data.sqlite');
 if(!fs.existsSync(file))return '尚无游戏查询数据库';
 const {DatabaseSync}=await import('node:sqlite');
 const db=new DatabaseSync(file,{readOnly:true});
 try{return db.prepare('PRAGMA quick_check').get().quick_check==='ok'?'游戏查询数据库正常':'数据库检查异常';}finally{db.close();}
}
