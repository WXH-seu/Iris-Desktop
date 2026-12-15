import {identityFromContext} from './commands.mjs';

// The channel has already applied sender/mention gates. Native dispatch retains
// final delivery, deduplication and TTS; this hook supplies only the reply text.
export function createDefaultRouter({runtime,routing}){
 return async(event,ctx)=>{
  if((ctx.channelId??event.channel)!=='qqbot')return;
  const content=(event.content??'').replace(/<@!?[^>]+>/g,'').trim();
  if(!content||/^[/／]/u.test(content))return;
  // QQ formats rich attachments with MEDIA: or descriptive tags. Keep those
  // messages on the existing attachment-capable path, including captioned images.
  if(/MEDIA:|^\s*-\s*(?:图片|语音|ASR)[:：]|\[(?:图片|语音|视频|文件|附件)|\[media attached:|<qq(?:img|voice|video|file)>/im.test(event.body??''))return;
  try{
   const identity=identityFromContext({...ctx,channel:event.channel??ctx.channelId,sessionKey:ctx.sessionKey??event.sessionKey,senderId:ctx.senderId??event.senderId});
   if(routing.selection(identity).mode!=='dsh')return;
   const result=await runtime.reply(identity,content);
   return {handled:true,text:result.text};
  }catch(e){
   // Never replay a failed new-engine request through the old model.
   return {handled:true,text:'新版暂时未完成：'+e.message+'\n可稍后重试；发送 /iris 切换 原版 可改用原有完整功能。'};
  }
 };
}
