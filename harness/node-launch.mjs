// Public SDK dshBin adapter: keep the official runtime on a supported Node,
// rather than Electron's private Node/V8 build. stdout remains protocol-only.
import {spawn} from 'node:child_process';import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';
const manifest=fileURLToPath(import.meta.resolve('@deepseek-ai/dsh/package.json'));
const pkg=JSON.parse(fs.readFileSync(manifest,'utf8'));
if(pkg.version!=='0.2.1-rc.2')throw Error('Harness runtime version differs from Iris lock');
const node=process.env.IRIS_NODE_RUNTIME;if(!node||!fs.existsSync(node))throw Error('Iris Node runtime is missing');
const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;delete env.IRIS_NODE_RUNTIME;
const child=spawn(node,[path.resolve(path.dirname(manifest),pkg.bin.dsh),...process.argv.slice(2)],{cwd:process.cwd(),env,stdio:'inherit',windowsHide:true});
child.on('error',e=>{process.stderr.write('Iris runtime launch failed: '+e.message+'\n');process.exitCode=1;});
child.on('exit',(code)=>process.exit(code??1));
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>{child.kill(signal);});
