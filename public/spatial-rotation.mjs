const axes = [[1,2],[2,0],[0,1]];
const square = [[0,0],[1,0],[1,1],[0,1]];
const colors = ['#31869b','#24677f','#79ddd0'];
const renderers = new WeakMap();

// Lattice vertices and exposed faces are constant for a question.
function prepareModel({bounds, cells, outline}) {
  const vertices = [], faces = [], guides = [], ids = new Map();
  const occupied = new Set(cells.map(cell => cell.join(',')));
  function vertex(point) {
    const key = point.join(',');
    if (!ids.has(key)) {
      ids.set(key, vertices.length);
      vertices.push(point.map((v,i) => v-bounds[i]/2));
    }
    return ids.get(key);
  }
  for (const cell of cells) {
    for (const [axis,[u,v]] of axes.entries()) {
      for (const sign of [-1,1]) {
        const neighbor = [...cell];
        neighbor[axis] += sign;
        if (occupied.has(neighbor.join(','))) continue;
        const corners = square.map(([a,b]) => {
          const p = [...cell];
          if (sign > 0) p[axis]++;
          p[u] += a; p[v] += b;
          return vertex(p);
        });
        faces.push({axis,sign,cell,corners});
      }
    }
  }
  if (outline) for (const [axis,[u,v]] of axes.entries()) {
    for (const [a,b] of square) {
      const p = [0,0,0];
      p[u] = a*bounds[u]; p[v] = b*bounds[v];
      const start = vertex(p);
      p[axis] = bounds[axis];
      guides.push({start,end:vertex(p),u,v,signU:2*a-1,signV:2*b-1});
    }
  }
  return {vertices,faces,guides};
}

// Each player owns their canvas and motion. Idle walls do not schedule frames.
export function createRotationView(question, panel, rect, time = {elapsedMs:0,active:true}) {
  const canvas = document.createElement('canvas');
  canvas.className = 'spatial-rotation';
  canvas.setAttribute('role','img');
  canvas.setAttribute('aria-label','可旋轉的立體題目 '+question.bankId);
  const {width,height} = rect;
  const ratio = Math.min(2, window.devicePixelRatio || 1) * 1.5;
  canvas.width = Math.round(width*ratio);
  canvas.height = Math.round(height*ratio);
  const ctx = canvas.getContext('2d');
  ctx.scale(canvas.width/width,canvas.height/height);
  ctx.lineJoin = 'round';
  const {vertices,faces,guides} = prepareModel(question.rotationModel);
  const scale = (Math.min(width,height)-24)/Math.hypot(...question.rotationModel.bounds);
  const xs = new Float64Array(vertices.length), ys = new Float64Array(vertices.length);
  let previousOctant, visibleFaces, visibleEdges;
  function draw(yaw,pitch) {
    const az = yaw*Math.PI/180, el = pitch*Math.PI/180;
    const ca = Math.cos(az), sa = Math.sin(az), ce = Math.cos(el), se = Math.sin(el);
    const signs = [ce*ca,ce*sa,se].map(v => Math.abs(v)<1e-9 ? 0 : Math.sign(v));
    const octant = signs.join(',');
    if (previousOctant !== octant) {
      previousOctant = octant;
      const depth = ({cell}) => cell[0]*signs[0]+cell[1]*signs[1]+cell[2]*signs[2];
      visibleFaces = faces.filter(f => f.sign === signs[f.axis]).sort((a,b) => depth(a)-depth(b));
      visibleEdges = guides.filter(e => e.signU === signs[e.u] || e.signV === signs[e.v]);
    }
    for (let i=0; i<vertices.length; i++) {
      const [x,y,z] = vertices[i];
      xs[i] = width/2 + scale*(-sa*x+ca*y);
      ys[i] = height/2 + scale*(se*(ca*x+sa*y)-ce*z);
    }
    ctx.clearRect(0,0,width,height);
    ctx.strokeStyle = '#153249'; ctx.lineWidth = 1.1;
    for (const {axis,corners:[a,b,c,d]} of visibleFaces) {
      ctx.fillStyle = colors[axis]; ctx.beginPath(); ctx.moveTo(xs[a],ys[a]);
      ctx.lineTo(xs[b],ys[b]); ctx.lineTo(xs[c],ys[c]); ctx.lineTo(xs[d],ys[d]);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 1.5; ctx.beginPath();
    for (const {start,end} of visibleEdges) {
      ctx.moveTo(xs[start],ys[start]); ctx.lineTo(xs[end],ys[end]);
    }
    ctx.stroke();
  }

  const initial = panel.rotationAngles ?? panel.camera;
  let yaw = initial.azimuthDegrees, pitch = initial.elevationDegrees;
  let sequence = panel.rotationTrail?.at(-1)?.sequence ?? 0, frame = 0;
  const waiting=[];
  let turn=null,spin=panel.autoRotation,anchor=time.elapsedMs,received=performance.now(),active=time.active;
  const running=()=>active && spin?.startedAtMs!=null;
  function paint(now){
    const elapsed=anchor+(active?Math.max(0,now-received):0);
    const autoMs=(spin?.accumulatedMs??0)+(spin?.startedAtMs!=null?Math.max(0,elapsed-spin.startedAtMs):0);
    draw(yaw+(autoMs%12000)*360/12000,pitch);
  }
  function schedule(){if(!frame && (running()||turn||waiting.length))frame=requestAnimationFrame(tick);}
  function tick(now){
    frame=0;if(!canvas.isConnected)return;
    if(!turn && waiting.length){
      turn={fromYaw:yaw,fromPitch:pitch,to:waiting.shift(),start:now,duration:Math.max(90,350/(1+waiting.length*.5))};
    }
    if(turn){
      const t=window.matchMedia('(prefers-reduced-motion: reduce)').matches?1:Math.min(1,Math.max(0,(now-turn.start)/turn.duration));
      const eased=t*t*(3-2*t);
      yaw=turn.fromYaw+(turn.to.azimuthDegrees-turn.fromYaw)*eased;
      pitch=turn.fromPitch+(turn.to.elevationDegrees-turn.fromPitch)*eased;
      if(t===1)turn=null;
    }
    paint(now);schedule();
  }
  function update(next,time){
    const now=performance.now(), changed=spin?.startedAtMs!==next.autoRotation?.startedAtMs ||
      spin?.accumulatedMs!==next.autoRotation?.accumulatedMs || active!==time.active;
    // Round time excludes paused time. Keep a local clock between packets.
    if(changed || Math.abs(time.elapsedMs-(anchor+now-received))>600){
      anchor=time.elapsedMs;received=now;
    }
    active=time.active;spin=next.autoRotation;
    const turns=next.rotationTrail;
    if(turns?.length && turns.at(-1).sequence>sequence){
      if(turns[0].sequence>sequence+1 || waiting.length>=12){
        turn=null;waiting.length=0;
        const latest=turns.at(-1);
        sequence=latest.sequence;yaw=latest.azimuthDegrees;pitch=latest.elevationDegrees;paint(now);
      }else for(const dest of turns)if(dest.sequence>sequence){waiting.push(dest);sequence=dest.sequence;}
    }
    if(changed)paint(now);
    if(!running()&&!turn&&!waiting.length && frame){cancelAnimationFrame(frame);frame=0;}
    schedule();
  }
  paint(received);schedule();
  renderers.set(canvas,update);return canvas;
}
export function updateRotationView(canvas,panel,time){
  renderers.get(canvas)?.(panel,time);
}
