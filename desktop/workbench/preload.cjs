const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('desk',{
 call:(action,value)=>ipcRenderer.invoke('workbench',action,value),
 onPage:fn=>ipcRenderer.on('page',(_,page)=>fn(page))
});
