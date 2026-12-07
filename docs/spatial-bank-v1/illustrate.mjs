const N=n=>Array.from({length:n},(_,i)=>i);
const ns='http://www.w3.org/2000/svg', axes=[0,1,2], dot=(u,v)=>u.reduce((s,n,i)=>s+n*v[i],0),rad=v=>v*Math.PI/180;
const fmt=v=>Math.round(v*100)/100, add=(p,k,n)=>p.map((v,i)=>v+(k===i?n:0));
const dims=c=>axes.map(k=>Math.max(...c.map(v=>v[k]))+1), eachBox=d=>N(d[0]).flatMap(x=>N(d[1]).flatMap(y=>N(d[2]).map(z=>[x,y,z])));
const pt=(az,el)=>{const a=rad(az),e=rad(el);return {eye:[Math.cos(e)*Math.cos(a),Math.cos(e)*Math.sin(a),Math.sin(e)],r:[-Math.sin(a),Math.cos(a),0],v:[Math.sin(e)*Math.cos(a),Math.sin(e)*Math.sin(a),-Math.cos(e)]};};
const corners=d=>[0,d[0]].flatMap(x=>[0,d[1]].flatMap(y=>[0,d[2]].map(z=>[x,y,z])));
function extent(d,c){const pts=corners(d),x=pts.map(p=>dot(p,c.r)),y=pts.map(p=>dot(p,c.v));return [Math.min(...x),Math.max(...x),Math.min(...y),Math.max(...y)];}
function sharedScale(ds,w,h,m){let scale=Infinity;for(const d of ds)for(const az of [45,135,225,315])for(const el of [35,125,215,305]){
  const [l,r,t,b]=extent(d,pt(az,el));scale=Math.min(scale,(w-2*m)/(r-l),(h-2*m)/(b-t));}return scale;}
function svg(model,d,{w=470,h=295,m=16,az=45,el=35,scale=sharedScale([d],w,h,m),highlight=[],tag='立體題圖'}={}){
  const c=pt(az,el),[l,r,t,b]=extent(d,c),xy=p=>[fmt(w/2+(dot(p,c.r)-(l+r)/2)*scale),fmt(h/2+(dot(p,c.v)-(t+b)/2)*scale)];
  const occupied=new Set(model.map(String)),accent=new Set(highlight.map(String)),faces=[];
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
    around.forEach(([ax,step],idx)=>{const neighbor=add(p,ax,step);if(occupied.has(String(neighbor))&&!occupied.has(String(add(neighbor,k,s))))return;
      g+=path(xy(cs[idx]),xy(cs[(idx+1)%4]),'#153249',ow);});
    faces.push([depth,g]);
  }
  return '<svg xmlns="'+ns+'" role="img" aria-label="'+tag+'" viewBox="0 0 '+w+' '+h+'">'+faces.sort((a,b)=>a[0]-b[0]).map(f=>f[1]).join('')+'</svg>';
}
function path(p,q,col,sw){
  return '<path d="M'+p.join(',')+'L'+q.join(',')+'" fill="none" stroke="'+col+'" stroke-width="'+sw+'" stroke-linecap="round"/>';
}

export {svg,eachBox,dims,sharedScale};
