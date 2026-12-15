import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import fs from 'node:fs';
const exec=promisify(execFile);
export const beijingTime=()=>new Date(Date.now()+8*3600000).toISOString().replace('Z','+08:00');
export function parseGpuCsv(text){return text.trim().split(/\r?\n/).filter(Boolean).map(line=>{const values=line.split(',').map(x=>Number(x.trim()));if(values.length!==5||values.some(v=>!Number.isFinite(v)))throw Error('Invalid GPU data');return Object.fromEntries(['index','totalMiB','usedMiB','freeMiB','utilizationPercent'].map((k,i)=>[k,values[i]]));});}
export class ResourceMonitor {
 constructor(file,gpuPids=()=>[]){this.file=file;this.gpuPids=gpuPids;this.latest={devices:null,windowsProcessGpu:null};this.peakDeviceMiB=null;this.phases={};this.lastWindows=0;}
 log(event,extra={}){try{if(fs.existsSync(this.file)&&fs.statSync(this.file).size>5*2**20)fs.renameSync(this.file,this.file+'.1');fs.appendFileSync(this.file,JSON.stringify({at:beijingTime(),event,pid:process.pid,...extra})+'\n');}catch{}}
 async sample(event='sample',extra={}){
  if(this.pending){await this.pending;return event==='sample'?this.latest:this.sample(event,extra);}
  this.pending=(async()=>{
   const sample={at:beijingTime(),devices:null,windowsProcessGpu:this.latest.windowsProcessGpu,scope:'NVIDIA whole-device usage includes other applications'};
   try{const {stdout}=await exec('nvidia-smi',['--query-gpu=index,memory.total,memory.used,memory.free,utilization.gpu','--format=csv,noheader,nounits'],{windowsHide:true,timeout:3500});sample.devices=parseGpuCsv(stdout);const used=sample.devices[0]?.usedMiB;if(used!==undefined){this.peakDeviceMiB=Math.max(this.peakDeviceMiB??0,used);this.phases[event]=Math.max(this.phases[event]??0,used);}}catch{sample.unavailable='NVIDIA 监测暂不可用';}
   if(process.platform==='win32'&&Date.now()-this.lastWindows>15000){
    const pids=this.gpuPids().filter(Number.isInteger);this.lastWindows=Date.now();
    if(pids.length){try{const pattern=`^pid_(${pids.join('|')})_`;const script=`Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUProcessMemory | Where-Object { $_.Name -match '${pattern}' } | Select-Object Name,DedicatedUsage,SharedUsage | ConvertTo-Json -Compress`;
     const {stdout}=await exec('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{windowsHide:true,timeout:5000});const rows=stdout.trim()?JSON.parse(stdout):[];sample.windowsProcessGpu={at:beijingTime(),scope:'desktop GPU subprocesses; Windows counters across adapters',pids,adapters:[].concat(rows).filter(Boolean).map(r=>({instance:r.Name,dedicatedMiB:Math.round(Number(r.DedicatedUsage)/2**20),sharedMiB:Math.round(Number(r.SharedUsage)/2**20)}))};
    }catch{sample.windowsProcessGpu=null;}}
   }
   this.latest=sample;this.log(event,{resources:sample,...extra});return sample;
  })();try{return await this.pending;}finally{this.pending=null;}
 }
 start(){this.sample('desktop_started');this.timer=setInterval(()=>this.sample(),5000);this.timer.unref();}
 stop(){clearInterval(this.timer);}
 summary(){return {latest:this.latest,peakDeviceMiB:this.peakDeviceMiB,phasePeaks:this.phases};}
}
