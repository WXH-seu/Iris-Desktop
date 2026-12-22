import {spawn} from 'node:child_process';
import path from 'node:path';
import {home,resolvePaths} from '../core/environment.mjs';
import {inspect} from '../services/health.mjs';
const [mode='workbench',...args]=process.argv.slice(2);
if(mode==='doctor')console.table(inspect());
else{
 const {python,gpt}=resolvePaths(),dir=path.join(home,'desktop');
 if(!['voice','workbench','desktop'].includes(mode))throw Error('请选择 workbench、desktop、voice 或 doctor');
 const proc=spawn(mode==='voice'?python:path.join(dir,'node_modules/electron/dist/electron.exe'),
  [mode==='voice'?path.join(home,'voice_service.py'):mode==='desktop'?dir:path.join(dir,'workbench'),...args],
  {cwd:home,env:{...process.env,IRIS_GPT_SOVITS_ROOT:gpt},windowsHide:true,stdio:'inherit'});
 proc.once('error',()=>{console.error('无法启动，请先安装依赖并运行 doctor。');process.exitCode=1;});
 proc.once('exit',code=>process.exitCode=code??1);
}
