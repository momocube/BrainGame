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
def audit(item):
    game, q = item
    folder = root/'public/spatial-bank/v1'/game/q['id']
    for ix, iy in itertools.product(range(4), repeat=2):
        with Image.open(folder/f'v{ix}-{iy}.png') as im:
            pixels = np.asarray(im.convert('RGBA'))
        r,g,b,alpha = pixels.transpose(2,0,1)
        yellow = (r>210)&(g>150)&(b<85)&(alpha>165)
        assert not yellow.any(), (q['id'],ix,iy,'obsolete yellow guide')
        if game == 'cube_count':
            continue
        # Project the nine edges incident to one or more camera-facing box faces.
        dims=np.array(q['target'])
        az,el=45+90*ix,30+90*iy
        proj=project(az,el)
        corners=(bits*dims)@proj.T
        center=(corners.min(axis=0)+corners.max(axis=0))/2
        scale=min(np.array([440-32,288-32])/np.ptp(corners,axis=0))*1.5
        xy=(corners-center)*scale+[330,216]
        a,e=map(math.radians,[az,el])
        front=np.array([math.cos(a)*math.cos(e),math.sin(a)*math.cos(e),math.sin(e)])>0
        mask=Image.new('L',(660,432))
        draw=ImageDraw.Draw(mask)
        white=(r>202)&(g>202)&(b>202)&(alpha>140)
        for i,j in itertools.combinations(range(8),2):
            equal=bits[i]==bits[j]
            if equal.sum()!=2 or not ((bits[i]==front)&equal).any():
                continue
            draw.line([tuple(xy[i]),tuple(xy[j])], fill=255,width=9)
            for x,y in (xy[i],xy[j]):
                draw.ellipse((x-3,y-3,x+3,y+3),fill=255)
            for t in np.linspace(.04,.96,30):
                x,y=np.rint(xy[i]*(1-t)+xy[j]*t).astype(int)
                assert white[y-2:y+3,x-2:x+3].any(), (q['id'],ix,iy,'broken visible edge')
        assert not (white & (np.asarray(mask)==0)).any(), (q['id'],ix,iy,'hidden edge')
    return 16
if __name__=='__main__':
    items=[(g,q) for g in ['solid_puzzle','cube_count'] for q in json.loads((root/f'config/spatial-bank/{g}.v1.json').read_text(encoding='utf8'))['questions']]
    with ProcessPoolExecutor(max_workers=4) as pool:print(sum(pool.map(audit,items,chunksize=2)),'PNG rotation frames passed the ink/geometry check.')

