import {cueFor,labels} from './emotion.mjs';

// Tempo relative to the original, extra internal pause in ms, torso lean in radians.
const styles={
 calm:    [1,   0, 0],
 joy:     [1.04,0, .022],
 shy:     [.95, 65,-.015],
 think:   [.96, 90,-.009],
 surprise:[1.055,0,-.032],
 care:    [.94, 60,.029],
 sleepy:  [.90,105,-.024]
};
export const toneOptions={auto:'自动跟随',...labels,off:'原始语音'};
export function delivery(text,cue,mode='auto'){
 const inferred=cueFor(text,cue);
 const enabled=Object.hasOwn(toneOptions,mode)&&mode!=='off';
 const chosen=enabled&&Object.hasOwn(styles,mode)?{...inferred,mood:mode,intensity:.8}:inferred;
 const [tempo,pause,lean]=styles[chosen.mood];
 const amount=enabled?Math.min(1,chosen.intensity/.8):0;
 return {enabled,cue:chosen,tempo:1+(tempo-1)*amount,pause:Math.round(pause*amount),lean:lean*amount};
}

export function fillToneMenu(select){
 for(const [key,name] of Object.entries(toneOptions))select.add(new Option(name,key));
}
export function toneHint(mode,current){
 if(mode==='off')return '保留原始语速和停顿';
 if(mode==='auto'&&!current)return '跟随对话情绪，自动调节语速和停顿';
 const plan=current??delivery('',null,mode);
 return labels[plan.cue.mood]+' · '+plan.tempo.toFixed(2)+'× · '+(plan.pause?'留白稍长':'自然停顿');
}
