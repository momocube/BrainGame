"""Check baked pixels against independent projections of each occupied cube and valid guide edge."""
import json,itertools,math
from pathlib import Path
from concurrent.futures import ProcessPoolExecutor
import numpy as np
from PIL import Image,ImageDraw,ImageFilter
root=Path(__file__).resolve().parents[2]
def project(a,e):
    a,e=map(math.radians,[a,e])
    return np.array([[-math.sin(a),math.cos(a),0],[math.sin(e)*math.cos(a),math.sin(e)*math.sin(a),-math.cos(e)]])
bits=np.array(list(itertools.product([0,1],repeat=3)))
def hull(points):
    pts=sorted(set(map(tuple,points)));out=[]
    for side in (pts,pts[::-1]):
        half=[]
        for p in side:
            while len(half)>1:
                a,b=half[-2:]
                if (b[0]-a[0])*(p[1]-a[1])>(b[1]-a[1])*(p[0]-a[0]):break
                half.pop()
            half.append(p)
        out+=half[:-1]
    return out
def audit(item):
    g,q=item;out=root/'public/spatial-bank/v1'/g/q['id'];is_p='target' in q
    d=np.array(q['target'] if is_p else [q['cols'],q['rows'],max(q['heights'])])
    corners=d*bits
    def xy_span(a,e):return np.ptp(corners@project(a,e).T,axis=0)
    scale=min(min(np.array([424,272])/xy_span(a,e)) for a in [45,135,225,315] for e in [35,125,215,305])*1.5
    missing=set(map(tuple,q.get('missing',[])));model=[np.array(v) for v in itertools.product(*(range(n) for n in d)) if v not in missing] if is_p else []
    for ia,ie in itertools.product(range(4),repeat=2):
        with Image.open(out/f'v{ia}-{ie}.png') as im: arr=np.asarray(im.convert('RGBA'))
        R,G,B,A=arr.transpose(2,0,1);yellow=(R>210)&(G>150)&(B<85)&(A>165)
        if not is_p:assert not yellow.any(),(q['id'],ia,ie,'invented yellow edge');continue
        if not yellow.any():continue
        proj=project(45+90*ia,35+90*ie);bounds=corners@proj.T;center=(bounds.min(axis=0)+bounds.max(axis=0))/2
        def xy(p):return ((p@proj.T-center)*scale+[330,216])
        silhouette=Image.new('L',(660,432));draw=ImageDraw.Draw(silhouette)
        for v in model:draw.polygon(hull(xy(bits+v)),fill=255)
        # Erode one pixel to exclude antialiasing at the real silhouette.
        material=np.asarray(silhouette.filter(ImageFilter.MinFilter(3)))>0
        assert not np.any(material&yellow),(q['id'],ia,ie,'yellow on solid face')
        legal=Image.new('L',(660,432));draw=ImageDraw.Draw(legal)
        for k in range(3):
            i,j=[i for i in range(3) if i!=k]
            for s,t in itertools.product([0,1],repeat=2):
                for n in range(d[k]):
                    p=np.zeros(3,dtype=int);p[k]=n;p[i]=s*d[i];p[j]=t*d[j];v=p.copy();v[i]-=s;v[j]-=t
                    if tuple(v) not in missing:continue
                    b=p.copy();b[k]+=1
                    draw.line([tuple(xy(p)),tuple(xy(b))],fill=255,width=8)
        assert not np.any(yellow&(np.asarray(legal)==0)),(q['id'],ia,ie,'guide off missing edge')
        if q['id']=='P001' and ia==ie==0:
            line=yellow[150:214,516:519].any(axis=1)
            assert sum(line[1:]!=line[:-1])>=5,'P001 right guide has no visible dash breaks'
            assert not yellow[250:320,290:340].any(),'P001 middle guide crosses real material'
    return 16
if __name__=='__main__':
    items=[(g,q) for g in ['solid_puzzle','cube_count'] for q in json.loads((root/f'config/spatial-bank/{g}.v1.json').read_text(encoding='utf8'))['questions']]
    with ProcessPoolExecutor(max_workers=4) as pool:print(sum(pool.map(audit,items,chunksize=2)),'PNG rotation frames passed the ink/geometry check.')

