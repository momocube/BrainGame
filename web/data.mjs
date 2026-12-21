import {banks} from 'game-media';
export const fileURLToPath=url=>url;
export function readFileSync(url){
  const name=url.pathname.split('/').pop();
  if(!Object.hasOwn(banks,name))throw Error('找不到題庫 '+name);
  return JSON.stringify(banks[name]);
}
export default {readFileSync};
