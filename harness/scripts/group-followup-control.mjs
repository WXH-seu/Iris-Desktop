import {status,saveSettings} from '../group-followup.mjs';
try{const [action,json]=process.argv.slice(2);if(action==='set')saveSettings(JSON.parse(json));else if(action!=='get')throw Error('操作无效');console.log(JSON.stringify({...status(),text:action==='set'?'群聊连续对话设置已保存，即时生效。':'已读取连续对话设置。'}));}catch(e){console.error(e.message);process.exitCode=1;}
