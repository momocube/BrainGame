// Clip the ray p(t) + s*eye, 0<=t<=1 and s>0, against each solid voxel.
// Its projection onto t is precisely the part of the guide hidden by that voxel.
export function guideRuns(a,b,eye,cells) {
  const eps=1e-7, d=b.map((v,k)=>v-a[k]), intervals=[];
  const far=2+Math.max(1,...cells.flatMap(p=>p.map((v,k)=>Math.abs(v-a[k])+Math.abs(d[k])+1)))*2;
  for(const cell of cells){
    let poly=[[0,eps],[1,eps],[1,far],[0,far]];
    for(let k=0;k<3 && poly.length;k++) for(const sign of [1,-1]){
      const bound=cell[k]+(sign===1?eps:1-eps);
      const f=([t,s])=>sign*(a[k]+t*d[k]+s*eye[k]-bound);
      const next=[];
      for(let i=0;i<poly.length;i++){
        const u=poly[i],v=poly[(i+1)%poly.length],fu=f(u),fv=f(v);
        if(fu>=0)next.push(u);
        if((fu>=0)!==(fv>=0)){const ratio=fu/(fu-fv);next.push(u.map((n,j)=>n+(v[j]-n)*ratio));}
      } poly=next;
    }
    if(poly.length){const t=poly.map(p=>p[0]);intervals.push([Math.min(...t),Math.max(...t)]);}
  }
  intervals.sort((x,y)=>x[0]-y[0]);
  const merged=[];
  for(const [lo,hi] of intervals){
    if(hi-lo<eps)continue;
    const prev=merged.at(-1);
    if(prev && lo<=prev[1]+eps*10)prev[1]=Math.max(prev[1],hi);else merged.push([lo,hi]);
  }
  const runs=[];let end=0;
  for(const [lo,hi] of merged){if(lo>end+eps*10)runs.push([end,lo,false]);runs.push([lo,hi,true]);end=hi;}
  if(end<1-eps*10)runs.push([end,1,false]);
  return runs;
}
