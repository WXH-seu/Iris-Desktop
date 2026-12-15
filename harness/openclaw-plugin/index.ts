import {definePluginEntry} from 'openclaw/plugin-sdk/plugin-entry';
import {createHarnessCommand} from './commands.mjs';
import {RoutingStore} from '../routing.mjs';
import {createDefaultRouter} from './router.mjs';
export default definePluginEntry({id:'iris-harness',name:'Iris 新版聊天',description:'QQ 普通文字默认使用新版，可按会话切换。',register(api){
 const routing=new RoutingStore();
 const runtime=createHarnessCommand({routing,createEngine:async identity=>{const {DshEngine}=await import('../engine.mjs');return new DshEngine({identity});}});
 api.registerCommand(runtime.command);
 api.on('before_dispatch',createDefaultRouter({runtime,routing}),{priority:100,timeoutMs:120000});
 let timer;
 api.registerService({id:'iris-harness-pool',start(){timer=setInterval(()=>runtime.closeIdle().catch(()=>{}),60000);timer.unref();},async stop(){clearInterval(timer);await runtime.close();}});
}});
