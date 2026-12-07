const N=n=>Array.from({length:n},(_,i)=>i);
const ns='http://www.w3.org/2000/svg', axes=[0,1,2], dot=(u,v)=>u.reduce((s,n,i)=>s+n*v[i],0),rad=v=>v*Math.PI/180;
const fmt=v=>Math.round(v*100)/100, add=(p,k,n)=>p.map((v,i)=>v+(k===i?n:0));
const dims=c=>axes.map(k=>Math.max(...c.map(v=>v[k]))+1), eachBox=d=>N(d[0]).flatMap(x=>N(d[1]).flatMap(y=>N(d[2]).map(z=>[x,y,z])));
const pt=(az,el)=>{const a=rad(az),e=rad(el);return {eye:[Math.cos(e)*Math.cos(a),Math.cos(e)*Math.sin(a),Math.sin(e)],r:[-Math.sin(a),Math.cos(a),0],v:[Math.sin(e)*Math.cos(a),Math.sin(e)*Math.sin(a),-Math.cos(e)]};};
const corners=d=>[0,d[0]].flatMap(x=>[0,d[1]].flatMap(y=>[0,d[2]].map(z=>[x,y,z])));
function extent(d,c){const pts=corners(d),x=pts.map(p=>dot(p,c.r)),y=pts.map(p=>dot(p,c.v));return [Math.min(...x),Math.max(...x),Math.min(...y),Math.max(...y)];}
function sharedScale(ds,w,h,m){let scale=Infinity;for(const d of ds)for(const az of [45,135,225,315])for(const el of [35,125,215,305]){
  const [l,r,t,b]=extent(d,pt(az,el));scale=Math.min(scale,(w-2*m)/(r-l),(h-2*m)/(b-t));}return scale;}
// For each unit of the 12 target edges, draw a guide only where its voxel is missing.
// Clip the guide to the parts from which a ray to the eye reaches no solid interior.
function visibleRuns(a,k,c,model){
  const eps=1e-6,blocked=[];
  for(const b of model){
    let s0=0,s1=Infinity;
    for(const j of axes.filter(j=>j!==k)){
      const s=(b[j]+eps-a[j])/c[j],t=(b[j]+1-eps-a[j])/c[j];s0=Math.max(s0,Math.min(s,t));s1=Math.min(s1,Math.max(s,t));}
    if(s1<=s0)continue;
    const x=s0*c[k],y=s1*c[k],lo=Math.max(0,b[k]+eps-a[k]-Math.max(x,y)),hi=Math.min(1,b[k]+1-eps-a[k]-Math.min(x,y));
    if(hi>lo+eps)blocked.push([lo,hi]);
  }
  let t=0;const out=[];for(const [lo,hi] of blocked.sort((a,b)=>a[0]-b[0])){if(lo>t+.001)out.push([t,lo]);t=Math.max(t,hi);}if(1>t+.001)out.push([t,1]);return out;
}
function svg(model,d,{w=470,h=295,m=16,az=45,el=35,scale=sharedScale([d],w,h,m),guide=true,highlight=[],tag='立體題圖'}={}){
  const c=pt(az,el),[l,r,t,b]=extent(d,c),xy=p=>[fmt(w/2+(dot(p,c.r)-(l+r)/2)*scale),fmt(h/2+(dot(p,c.v)-(t+b)/2)*scale)];
  const occupied=new Set(model.map(String)),accent=new Set(highlight.map(String)),faces=[],lines=[],ink=[new Map(),new Map(),new Map()];
  const sw=w<200?1.05:1.5,ow=w<200?1.7:2.3;
  const faceTone=['#31869b','#24677f','#79ddd0'],answerTone=['#cd914b','#ecc078','#ffe0a0'];
  for(const p of model)for(const k of axes){
    const s=Math.sign(c.eye[k]);if(occupied.has(String(add(p,k,s))))continue;
    const [i,j]=axes.filter(v=>v!==k),o=add(p,k,s>0?1:0),cs=[o,add(o,i,1),add(add(o,i,1),j,1),add(o,j,1)];
    const center=p.map((n,a)=>n+.5+(a===k?s*.5:0));
    // Painter order for axis-aligned unit voxels; a face farther along a sightline is drawn first.
    const depth=dot(center,c.eye.map(Math.sign)),color=(accent.has(String(p))?answerTone:faceTone)[k];
    let g='<polygon points="'+cs.map(x=>xy(x).join(',')).join(' ')+'" fill="'+color+'" stroke="#153249" stroke-linejoin="round" stroke-width="'+sw+'"/>';
    const around=[[j,-1],[i,1],[j,1],[i,-1]];
    around.forEach(([ax,step],idx)=>{const u=cs[idx],v=cs[(idx+1)%4],dir=axes.find(i=>u[i]!==v[i]),lo=u[dir]<v[dir]?u:v;
      if(guide)ink[dir].set(String(lo),lo);
      const neighbor=add(p,ax,step);if(occupied.has(String(neighbor))&&!occupied.has(String(add(neighbor,k,s))))return;
      g+=path(xy(cs[idx]),xy(cs[(idx+1)%4]),'#153249',ow);});
    faces.push([depth,g]);
  }
  if(guide)for(const k of axes){const [i,j]=axes.filter(a=>a!==k);
    for(const hi of [0,1])for(const hj of [0,1])for(let n=0;n<d[k];n++){
      const a=[0,0,0];a[k]=n;a[i]=hi*d[i];a[j]=hj*d[j];
      const adj=a.slice();adj[i]-=hi;adj[j]-=hj;if(occupied.has(String(adj)))continue;
      let runs=visibleRuns(a,k,c.eye,model);const start=xy(a),end=xy(add(a,k,1)),dx=end[0]-start[0],dy=end[1]-start[1],len=Math.hypot(dx,dy);
      // A physically different edge can project to the same pixels. Keep the real ink.
      for(const other of ink[k].values()){
        if(!runs.length)break;const pos=xy(other),u=pos[0]-start[0],v=pos[1]-start[1];
        if(Math.abs(u*dy-v*dx)>len*2.2)continue;const offset=(u*dx+v*dy)/(len*len);
        if(offset>=1||offset+1<=0)continue;
        for(const [t0,t1] of visibleRuns(other,k,c.eye,model)){const low=offset+t0,high=offset+t1;
          runs=runs.flatMap(([a,b])=>[[a,Math.min(b,low)],[Math.max(a,high),b]].filter(([a,b])=>b>a+.001));}}
      for(const [lo,high] of runs){const x=xy(add(a,k,lo)),y=xy(add(a,k,high));
        lines.push(path(x,y,'#503b1c',3.6,'6 4'),path(x,y,'#ffcf32',2.05,'6 4'));}}}
  // Guides describe empty space. Painting them behind the opaque union also removes
  // portions projected on a real face (even when the mathematical guide is nearer).
  return '<svg xmlns="'+ns+'" role="img" aria-label="'+tag+'" viewBox="0 0 '+w+' '+h+'">'+lines.join('')+faces.sort((a,b)=>a[0]-b[0]).map(f=>f[1]).join('')+'</svg>';
}
function path(p,q,col,sw,dash=''){
  let d='M'+p.join(',')+'L'+q.join(',');
  if(dash){const dx=q[0]-p[0],dy=q[1]-p[1],length=Math.hypot(dx,dy);d='';
    const at=t=>[fmt(p[0]+t/length*dx),fmt(p[1]+t/length*dy)].join(',');
    for(let t=0;t<length;t+=10)d+='M'+at(t)+'L'+at(Math.min(length,t+6));}
  return '<path d="'+d+'" fill="none" stroke="'+col+'" stroke-width="'+sw+'" stroke-linecap="'+(dash?'butt':'round')+'"/>';
}

export {svg,eachBox,dims,sharedScale};
