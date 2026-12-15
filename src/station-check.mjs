import { resolvePlayerLayout } from './player-layouts.mjs';

// This preview never starts a session or sends game actions.
export function createStationCheck(config, count) {
  if (![9,10].includes(count)) throw new Error('請選擇九人或十人站位');
  const { players } = resolvePlayerLayout(config, count);
  const inside = (p,r) => p.x >= r.x && p.x < r.x+r.width && p.y >= r.y && p.y < r.y+r.height;
  function locate(point, face=null) {
    if (!point) return null;
    const z = players.find(z => inside(point,z.rect) && z.sources.some(s => (face===null || s.face===face) && inside(point,s)));
    if (!z) return null;
    let u=(point.x-z.rect.x)/z.rect.width, v=(point.y-z.rect.y)/z.rect.height;
    if (z.rotationDegrees===90) [u,v]=[v,1-u];
    else if (z.rotationDegrees===180) [u,v]=[1-u,1-v];
    else if (z.rotationDegrees===270) [u,v]=[1-v,u];
    return {zoneId:z.id,u,v};
  }
  const hits={}; let last=null, revision=0;
  return {
    count, players, locate,
    record(point, face=null) {
      if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return false;
      const pos=locate(point,face);
      last={x:Math.round(point.x), y:Math.round(point.y), id:pos?.zoneId??null};
      if (pos) {
        last.col=Math.min(4,1+Math.floor(pos.u*4)); last.row=Math.min(4,1+Math.floor(pos.v*4)); hits[pos.zoneId]=last;
      }
      revision++; return true;
    },
    snapshot:()=>({count,revision,last,hits:{...hits},zones:players.map(({id,rotationDegrees,rect})=>({id,rotationDegrees,rect}))})
  };
}
