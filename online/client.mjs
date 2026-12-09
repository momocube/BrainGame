const worker = new SharedWorker(new URL('./worker.mjs', import.meta.url), {type:'module', name:'brain-game-v56'});
const port=worker.port, pending=new Map(), streams=new Map();
let next=0;
port.onmessage=({data})=>{
  if(data.kind==='event'){
    const stream=streams.get(data.id); if(!stream) return;
    const event=new MessageEvent(data.type,{data:JSON.stringify(data.value),lastEventId:data.clientId});
    stream.dispatchEvent(event); if(data.type==='message') stream.onmessage?.(event);
  }else if(data.kind==='response'){
    const resolve=pending.get(data.id); if(resolve){pending.delete(data.id);resolve(new Response(data.raw??JSON.stringify(data.value),{status:data.status,headers:{'content-type':data.mime??'application/json'}}));}
  }
};
worker.onerror=()=>{for(const resolve of pending.values())resolve(new Response(JSON.stringify({error:'無法載入遊戲服務，請重新整理頁面。'}),{status:503})); pending.clear(); for(const stream of streams.values()) stream.onerror?.();};
export function localFetch(url,options={}){
  if(typeof url!=='string' || !url.startsWith('/api/')) return globalThis.fetch(url,options);
  const id=++next;
  return new Promise(resolve=>{pending.set(id,resolve);port.postMessage({kind:'request',id,url,method:options.method??'GET',body:options.body?JSON.parse(options.body):{}});});
}
export class LocalEvents extends EventTarget{
  constructor(url){super();this.id=++next;streams.set(this.id,this);port.postMessage({kind:'subscribe',id:this.id,url});}
  close(){streams.delete(this.id);port.postMessage({kind:'unsubscribe',id:this.id});}
}
window.addEventListener('pagehide',()=>{port.postMessage({kind:'leave'});});
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
