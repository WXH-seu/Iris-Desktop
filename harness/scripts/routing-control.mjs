import {RoutingStore,modeLabel} from '../routing.mjs';
try{
 const store=new RoutingStore();const [action,mode]=process.argv.slice(2);
 if(action==='set')store.setGlobal(mode);
 else if(action!=='get')throw Error('操作无效');
 const current=store.global();console.log(JSON.stringify({mode:current,text:`QQ 默认：${modeLabel(current)}。会话个人设置继续保留；/iris 切换 默认 可恢复跟随。`}));
}catch(e){console.error(e.message);process.exitCode=1;}
