// Local, stroke-based icons. Each button keeps a short label or an accessible name.
const paths={
 chat:'M4 18l-1 4 5-3h9a4 4 0 004-4V7a4 4 0 00-4-4H7a4 4 0 00-4 4v8q0 2 1 3Z M8 9h8m-8 4h5',
 skin:'M8 3q4 6 8 0l6 4-3 5-2-1v10H7V11l-2 1-3-5Z',
 wave:'M3 10v4m4-9v14m5-17v20m5-15v10m4-7v4',
 game:'M8 6h8q4 0 5 5l1 6q-1 5-6-1H8q-5 6-6 1l1-6q1-5 5-5Z M6 11h4m-2-2v4m7-1h.1m2-2h.1',
 send:'M3 3l18 9-18 9 2-9Z M5 12h10',
 stop:'M7 5h10q2 0 2 2v10q0 2-2 2H7q-2 0-2-2V7q0-2 2-2Z',
 play:'M6 4v16l14-8Z',pause:'M8 5v14m8-14v14',
 down:'M5 9l7 7 7-7',right:'M9 5l7 7-7 7',minus:'M5 12h14',
 panel:'M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2ZM9 3v18',
 heart:'M12 21S2 15 2 8a5 5 0 0110-1A5 5 0 0122 8c0 7-10 13-10 13Z',
 star:'M10 4Q9 12 2 13q7 1 8 9 1-8 8-9-7-1-8-9ZM19 2v6m-3-3h6',
 pin:'M8 3h8l-1 8 4 3v1H5v-1l4-3Z M12 15v7',
 reset:'M4 10a8 8 0 118 10 8 8 0 01-7-4 M4 4v6h6',
 refresh:'M3 11a9 9 0 0116-5l2 3m0-6v6h-6 M21 13a9 9 0 01-16 5l-2-3m0 6v-6h6',
 close:'M6 6l12 12M6 18L18 6',check:'M4 12l5 5L20 6',
 eye:'M2 12Q12-4 22 12 12 28 2 12ZM15 12a3 3 0 11-6 0 3 3 0 116 0',
 volume:'M3 9h4l5-5v16l-5-5H3ZM16 8q4 4 0 8m3-11q7 7 0 14',
 mute:'M3 9h4l5-5v16l-5-5H3Z M16 9l6 6m0-6-6 6',
 home:'M3 3h7v9H3ZM14 3h7v6h-7ZM3 16h7v5H3ZM14 13h7v8h-7Z',
 person:'M16 7a4 4 0 11-8 0 4 4 0 118 0ZM4 21a8 7 0 0116 0',
 group:'M14 7a4 4 0 11-8 0 4 4 0 118 0ZM2 21a8 7 0 0116 0M18 4q5 3 0 6M19 15q3 1 3 6',
 box:'M3 7l9-5 9 5v10l-9 5-9-5ZM3 7l9 5 9-5M12 12v10M8 4l9 5',
 trophy:'M7 3h10v5q0 7-5 7T7 8ZM7 5H3q0 7 5 6m9-6h4q0 7-5 6M12 15v5m-5 1h10',
 rank:'M3 21V10h6v11m0 0V4h6v17m0 0v-8h6v8M2 21h20',
 link:'M10 14l4-4m-6 1-3 3a4 4 0 006 6l3-3m2-4 3-3a4 4 0 00-6-6l-3 3',
 help:'M22 12a10 10 0 11-20 0 10 10 0 1120 0M9 9a3 3 0 115 2l-2 2v1m0 3v.2',
 folder:'M3 5h7l2 3h9v12H3Z',edit:'M4 16L17 3l4 4L8 20l-5 1ZM14 6l4 4',
 pulse:'M2 12h5l3-9 4 18 3-9h5',power:'M12 2v10M6 5a9 9 0 1012 0',
 gear:'M9 4l3-2 3 2 3 .2 2 3-.3 3 2 2-2 4-1 3-4 1-3 2-3-2-4-1-1-3-2-4 2-2-.3-3 2-3ZM16 12a4 4 0 11-8 0 4 4 0 118 0',
 save:'M4 3h13l4 4v14H3V3ZM8 3v6h8V3M7 21v-7h10v7',
 export:'M12 2v13m-5-5 5 5 5-5M4 16v5h16v-5',
 globe:'M22 12a10 10 0 11-20 0 10 10 0 1120 0M2 12h20M12 2q-9 10 0 20 9-10 0-20',
 chip:'M5 5h14v14H5ZM9 9h6v6H9ZM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3',
 moon:'M20 15a9 9 0 01-11-12 10 10 0 1011 12Z',clock:'M22 12a10 10 0 11-20 0 10 10 0 1120 0M12 6v6l4 2',
 smile:'M22 12a10 10 0 11-20 0 10 10 0 1120 0M8 14q4 5 8 0M8 9v.4M16 9v.4',
 camera:'M3 7h5l2-3h4l2 3h5v13H3ZM16 13a4 4 0 11-8 0 4 4 0 118 0',
 search:'M18 10a8 8 0 11-16 0 8 8 0 1116 0M16 16l6 6',
 music:'M9 17V6l11-3v11M9 17a3.5 3 0 11-7 0 3.5 3 0 117 0M20 14a3.5 3 0 11-7 0 3.5 3 0 117 0'
};
export function icon(key){
 const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
 svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('class','icon');svg.setAttribute('aria-hidden','true');
 const p=document.createElementNS(svg.namespaceURI,'path');
 p.setAttribute('d',paths[key]||paths.star);svg.append(p);return svg;
}
export function decorate(root=document){
 for(const node of root.querySelectorAll('[data-icon]')){
  const old=node.querySelector(':scope > svg.icon');
  if(old)old.remove();
  node.prepend(icon(node.dataset.icon));
 }
}
export function showSkins(box,skins,choose,base='./art/'){
 box.replaceChildren();
 for(const skin of skins){
  const button=document.createElement('button');button.type='button';button.className='look';button.dataset.skin=skin.id;
  const img=new Image();img.alt='';img.src=base+skin.id+'.webp';
  const text=document.createElement('span');text.textContent=skin.name;
  button.append(img,text,icon('check'));button.onclick=()=>choose(skin.id);box.append(button);
 }
}
export function motionList(select,clips){
 const groups=new Map(['待机与互动','移动与姿态','战斗','其他'].map(name=>{
  const group=document.createElement('optgroup');group.label=name;return [name,group];
 }));
 const common={UiStand1:'日常待机',Stand1:'站立一',Stand2:'站立二',Standchange:'切换站姿',Born:'登场',Win:'胜利',Run:'跑步',Walk:'行走',Standup:'起身',Stop:'停步',RunStart:'起跑',StandAct0101:'待机互动'};
 for(const [index,clip] of clips.entries()){
  const name=clip.name;
  const category=/stand|boardact|idle|touch|born|win/i.test(name)?'待机与互动':/walk|run|turn|move|stop/i.test(name)?'移动与姿态':/attack|hit|death|stun/i.test(name)?'战斗':'其他';
  const text=common[name]??(/BoardAct/.test(name)?'互动 '+name.slice(-4):/Attack/.test(name)?'攻击 '+name.slice(6):'');
  const duration=Number.isFinite(clip.duration)?' · '+clip.duration.toFixed(1)+'s':'';
  groups.get(category).append(new Option((text?text+' / ':'')+name+duration,String(clip.index??index)));
 }
 select.replaceChildren(...[...groups.values()].filter(el=>el.childElementCount));
}
export function highlight(box,id){
 for(const b of box.children)b.setAttribute('aria-pressed',String(b.dataset.skin===id));
}
