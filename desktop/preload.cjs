const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('iris',{
 invoke:(action,arg)=>ipcRenderer.invoke('iris',action,arg),
 onEvent:callback=>{const listener=(_,event)=>callback(event);ipcRenderer.on('iris-event',listener);return()=>ipcRenderer.removeListener('iris-event',listener);}
});
