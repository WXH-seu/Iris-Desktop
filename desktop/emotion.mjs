// Local fallback is shared by both chat engines and the read-aloud button.
export const labels={calm:'平静',joy:'开心',shy:'害羞',think:'思考',surprise:'惊讶',care:'关心',sleepy:'困倦'};
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
export function validCue(c){
 return !!c&&Object.hasOwn(labels,c.mood)&&Number.isFinite(c.intensity)&&Number.isFinite(c.seconds);
}
export function cueFor(text,cue){
 if(validCue(cue))return {mood:cue.mood,intensity:clamp(cue.intensity,0,1),seconds:clamp(cue.seconds,1,12)};
 const s=String(text).slice(0,600);
 let mood='calm';
 if(/晚安|困了|困倦|想睡|睡个好觉|睡意|打哈欠|好梦|🥱/.test(s))mood='sleepy';
 else if(/害羞|脸红|不好意思|心跳|难为情|过奖|😳/.test(s))mood='shy';
 else if(/别担心|别难过|不开心|不舒服|休息|辛苦|陪着你|抱抱|照顾|注意身体|没关系|心疼|担心|难受/.test(s))mood='care';
 else if(/没想到|居然|竟然|哇[！!]|真的吗|天哪|[!！][?？]|😮/.test(s))mood='surprise';
 else if(/太好|开心|高兴|真棒|恭喜|哈哈|太棒|喜欢|好耶|谢谢|好消息|欢迎|[😄😊🎉]/u.test(s))mood='joy';
 else if(/想想|让我想|思考|或许|分析|可能是|不确定|[？?]$/.test(s))mood='think';
 return {mood,intensity:mood==='calm'?.42:/[！!]/.test(s)?.85:.68,seconds:clamp(2.6+s.length*.105,3,9)};
}

// Only the desktop DSH instance installs this adapter. Strip the metadata
// before display history, text-to-speech and local control results.
export const desktopExpression={
 instruction:'只在桌面普通对话的自然语言回答末尾另起一行附加一条表情标记，如 [iris:joy,0.7,4]。依次填写你此刻表达的情绪 calm/joy/shy/think/surprise/care/sleepy、0 至 1 的强度、1 至 12 的持续秒数。不要解释标记。用户要求原样输出或结构化数据时省略。',
 parse(raw){
  const text=String(raw).replace(/(?:^|\r?\n)\s*\[iris:[^\]\r\n]{1,90}\]\s*$/i,'').trimEnd();
  if(!text)return {text:'…'};
  const m=String(raw).slice(text.length).match(/^\s*\[iris:\s*([a-z]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*\]\s*$/i);
  if(!m)return {text};
  const cue={mood:m[1].toLowerCase(),intensity:Number(m[2]),seconds:Number(m[3])};
  return validCue(cue)?{text,cue:cueFor(text,cue)}:{text};
 }
};
