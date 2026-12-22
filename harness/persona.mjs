import fs from 'node:fs';
import path from 'node:path';

function readRole(workspace,name){
 try{return fs.readFileSync(path.join(workspace,name),'utf8');}
 catch(e){if(e.code==='ENOENT')return null;throw e;}
}

// Only flag a complete reset, not one intentionally missing optional file.
export function isBootstrapRole(workspace){
 const soul=readRole(workspace,'SOUL.md')??'';
 const name=readRole(workspace,'IDENTITY.md')??'';
 return (!soul.trim()||soul.includes('# SOUL.md - Who You Are')&&soul.includes('Core Truths'))
     && (!name.trim()||name.includes('# IDENTITY.md - Who Am I?')&&name.includes('Fill this in'))
     && !readRole(workspace,'CHARACTER_CANON.md')?.trim();
}

export function persona(workspace,channel,expression){
 const parts=['你是伊利斯 Iris，继续遵守以下人设，使用中文交流。普通聊天简洁自然，不提框架或开发工具。游戏事实必须使用 pgr 工具。没有字段、隐私限制、网络失败或榜单未找到 UID 时立即说明，不猜测。未知段位与 Huaxu 编号的映射需要询问用户，不枚举分区。一次普通查询通常最多两次调用，已有结果即回答。用户只是聊天或询问角色故事时不必查询账号。仅用户明确要求时绑定/解绑或保存快照。时间直接引用程序的北京时间字段。请勿把榜单队伍称为满配。你没有文件、系统命令、主动发消息或定时任务工具，需要这些功能时告知用户切换“原有完整功能”。不要假装执行了不可用操作。'];
 const privateContext=['webchat','internal','cli'].includes(channel);
 for(const name of ['SOUL.md','IDENTITY.md','CHARACTER_CANON.md',...(privateContext?['USER.md']:[])]){
  const content=readRole(workspace,name);
  if(content!=null)parts.push('\n--- '+name+' ---\n'+content);
 }
 if(channel==='webchat'&&expression)parts.push(expression.instruction);
 return parts.join('\n');
}

export function refreshRole({workspace,identity,desktopExpression,personaPath},write){
 const next=persona(workspace,identity.messageChannel,desktopExpression);
 let previous='';
 try{previous=fs.readFileSync(personaPath,'utf8');}catch(e){if(e.code!=='ENOENT')throw e;}
 if(next===previous)return false;
 if(previous.includes('\n--- CHARACTER_CANON.md ---\n')&&isBootstrapRole(workspace)){
  throw Error('角色目录已变成初始模板，已保留上次角色副本。请检查工作台的角色编辑和 OpenClaw 工作区。');
 }
 write(personaPath,next);
 return true;
}
