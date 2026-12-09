import {sha256} from './sha256.mjs';
export const randomUUID = () => crypto.randomUUID();
const word = () => crypto.getRandomValues(new Uint32Array(1))[0];
function randomInt(n) { const limit=2**32-(2**32%n); let x; do{x=word()}while(x>=limit); return x%n; }
export default {randomUUID,randomInt,randomBytes:()=>({readUInt32LE:word}),
  createHash:()=>({update:s=>({digest:()=>Array.from(atob(sha256(s).replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0).toString(16).padStart(2,'0')).join('')})})};
