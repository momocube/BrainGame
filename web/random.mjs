// Same synchronous question identifiers as the Pages build.
import {sha256} from './node_modules/es-toolkit/dist/util/hash/sha256.mjs';
const word=()=>globalThis.crypto.getRandomValues(new Uint32Array(1))[0];
export function randomUUID(){
  if(globalThis.crypto.randomUUID) return globalThis.crypto.randomUUID();
  const bytes=globalThis.crypto.getRandomValues(new Uint8Array(16));
  bytes[6]=(bytes[6]&15)|64;
  bytes[8]=(bytes[8]&63)|128;
  return Array.from(bytes,(x,i)=>([4,6,8,10].includes(i)?'-':'')+x.toString(16).padStart(2,'0')).join('');
}
function randomInt(n){
  const limit=2**32-2**32%n;
  let x;
  do{x=word()}while(x>=limit);
  return x%n;
}
function digest(s){
  const data=atob(sha256(s).replaceAll('-','+').replaceAll('_','/'));
  return Array.from(data,c=>c.charCodeAt(0).toString(16).padStart(2,'0')).join('');
}
export default {randomUUID,randomInt,randomBytes:()=>({readUInt32LE:word}),
  createHash:()=>({update:s=>({digest:()=>digest(s)})})};

