export class RenderBudget{
 constructor(){this.level=0;this.slow=0;this.stable=0;}
 update({adaptive,photo,interacting,preparing,profile,free,busyGpu,measured,target}){
  const tight=Number.isFinite(free)&&free<850;
  if(!adaptive||photo)this.level=this.slow=this.stable=0;
  else if(tight||preparing||profile==='gaming'){
   this.level=2;this.stable=0;
  }else{
   const slow=busyGpu>=92||interacting&&measured>0&&measured<target*.69;
   this.slow=slow?this.slow+1:0;
   this.stable=slow?0:this.stable+1;
   if(this.slow>=3){this.level=Math.min(2,this.level+1);this.slow=0;}
   if(this.stable>=7){this.level=Math.max(0,this.level-1);this.stable=0;}
  }
  return {cap:[Infinity,1.25,1][this.level],fps:[60,30,20][this.level],
   label:photo?'摄影优先':!adaptive?'手动画质':this.level===0?'正常':preparing?'语音加载':tight?'显存紧张':profile==='gaming'?'游戏节能':'负载调节'};
 }
}
