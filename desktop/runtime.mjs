export const PROFILES={
 companion:{fps:30,idleFps:12,quality:'balanced',effects:false},
 gaming:{fps:24,idleFps:5,quality:'low',effects:false},
 focus:{fps:15,idleFps:5,quality:'low',effects:false},
};
export function effectiveFps({hidden,paused,busy,speaking,now,lastInteraction,prefs}){
 if(hidden)return 0;if(paused)return Math.min(5,prefs.fps);
 return busy||speaking||now-lastInteraction<8000?prefs.fps:Math.min(prefs.fps,prefs.idleFps);
}
export function speechText(input){return String(input)
 .replace(/```[\s\S]*?```/g,'，代码内容略。').replace(/!?\[([^\]]*)\]\([^)]*\)/g,'$1')
 .replace(/https?:\/\/[^\s<>]+/g,'').replace(/<[^>]*>/g,'').replace(/[*#`_>|]/g,'').replace(/\s+/g,' ').trim().slice(0,600);}
export function textureEstimateMiB(textures){let bytes=0;for(const texture of new Set(textures)){const image=texture.image;if(image?.width&&image?.height)bytes+=image.width*image.height*4*(texture.generateMipmaps?4/3:1);}return Math.round(bytes/2**20);}
export class SpeechQueue {
 constructor(play,cancel){this.play=play;this.cancel=cancel;this.pending=[];this.processing=false;this.epoch=0;}
 clear(){this.epoch++;this.pending.length=0;this.cancel();}
 manual(text){this.clear();return this.play(text);}
 enqueue(text){if(!text)return;this.pending.push(text);if(this.pending.length>2)this.pending.shift();this.drain();}
 async drain(){if(this.processing)return;this.processing=true;const epoch=this.epoch;try{while(this.pending.length&&epoch===this.epoch){const result=await this.play(this.pending.shift());if(result.started)await result.finished;}}finally{this.processing=false;if(this.pending.length)this.drain();}}
}
