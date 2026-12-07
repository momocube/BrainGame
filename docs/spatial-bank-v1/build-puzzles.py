"""Author the ten graded sets of fixed spatial puzzles."""
from itertools import permutations, product
from functools import lru_cache
from pathlib import Path
import json
import random

rng = random.Random(7043910)
dimensions = [(3,2,2),(4,2,2),(3,3,2),(4,2,3),(3,3,3),(4,3,3),(4,4,3),(4,4,4),(4,4,4),(4,4,4)]
heights = [2,2,2,3,3,3,3,3,4,4]
near_counts = [0,0,1,1,2,2,3,3,4,5]
min_branches = [0,0,0,1,1,2,2,2,3,4]
axes = range(3)
dirs = [tuple(d if k==a else 0 for k in axes) for a in axes for d in [-1,1]]
rotations = [(p,s) for p in permutations(axes) for s in product([-1,1],repeat=3)
             if s[0]*s[1]*s[2]*(-1)**sum(p[i]>p[j] for i in axes for j in range(i+1,3))==1]
def step(p,d):
    return tuple(p[k]+d[k] for k in axes)
@lru_cache(None)
def neighbors(p):
    return frozenset(step(p,d) for d in dirs)
def connected(c):
    stack=[next(iter(c))]; seen=set(stack)
    while stack:
        extra=(neighbors(stack.pop())&c)-seen
        seen.update(extra); stack.extend(extra)
    return len(seen)==len(c)
def normalize(c):
    mins=tuple(map(min,zip(*c)))
    return tuple(sorted(tuple(v-m for v,m in zip(p,mins)) for p in c))
def orientations(c):
    return sorted({normalize([tuple(p[a]*s[i] for i,a in enumerate(perm)) for p in c]) for perm,s in rotations})
def shape_size(c):
    return tuple(max(v)-min(v)+1 for v in zip(*c))
def surface_open(h,box,dirs_to_check):
    def open_ray(p,d):
        while p in box:
            if p not in h:return False
            p=step(p,d)
        return True
    return sum(any(open_ray(p,d) for d in dirs_to_check) for p in h)
def grow(box,n):
    cells={rng.choice(sorted(box))}
    while len(cells)<n:
        frontier=set.union(*(set(neighbors(p)) for p in cells)) & box - cells
        cells.add(rng.choice(sorted(frontier)))
    return cells
def can_see(origin, eye, cells):
    for cell in cells:
        start=0;end=1e4
        for i in axes:
            a=(cell[i]-origin[i])/eye[i];b=(cell[i]+1-origin[i])/eye[i]
            start=max(start,min(a,b));end=min(end,max(a,b))
            if end<=start+1e-6:break
        if end>start+1e-6:return False
    return True
def option_view(c,dim,layers,avoid=None):
    eye=(.497,-.709,.5)
    best=None
    for view in rng.sample(c,len(c)):
        sz=shape_size(view)
        if any(sz[a]>dim[a] for a in axes) or sz[2]!=layers:continue
        visible=0;faces=0
        for cell in view:
            count=0
            for k in axes:
                d=1 if eye[k]>0 else -1
                center=[v+.5 for v in cell];center[k]+=d*.501
                if can_see(center,eye,view):count+=1
            visible+=count>0;faces+=count
        score=(visible,faces,view!=avoid)
        if best is None or score>best[0]:best=(score,view)
    return best[1]

def visible_faces(cells):
    eye=(.497,-.709,.5)
    faces=[]
    for cell in cells:
        for axis in axes:
            origin=[v+.5 for v in cell]
            origin[axis]+=.501 if eye[axis]>0 else -.501
            if can_see(origin,eye,cells):
                faces.append((tuple(cell),axis))
    return frozenset(faces)

def distinguish_choices(q):
    seen=set()
    for choice in q['choices']:
        visible=visible_faces(choice['cells'])
        if visible in seen:
            alternatives=[]
            for view in orientations(choice['cells']):
                size=shape_size(view)
                if size[2]!=q['layers'] or any(a>b for a,b in zip(size,q['target'])):continue
                signature=visible_faces(view)
                if signature not in seen:alternatives.append((len(signature),view,signature))
            _,choice['cells'],visible=max(alternatives,key=lambda item:item[0])
        seen.add(visible)
def make_hole(i,dim,box,used):
    n=i+4; layers=heights[i]
    for _ in range(12000):
        h=grow(box,n);size=shape_size(h)
        if size[2]!=layers or (i>=3 and min(size)<2):continue
        branches=sum(len(neighbors(p)&h)>=3 for p in h)
        if branches<min_branches[i] or (i==0 and branches>1):continue
        if i>=5 and len({frozenset((x,y) for x,y,z in h if z==level) for level in set(p[2] for p in h)})<layers:continue
        if not connected(box-h) or surface_open(h,box,dirs)!=n:continue
        # The starting camera sees the positive faces; a beginner's notch opens towards it.
        front=surface_open(h,box,dirs[1::2])
        if front < (n if i<2 else (n+1)//2):continue
        if i<2 and sum(can_see([x+.5 for x in p],(.612,.612,.5),box-h) for p in h)<n-1:continue
        key=orientations(box-h)[0]
        if key in used:continue
        return h,key
    raise ValueError(('no hole',i))
def choices(h,i,dim,box):
    centered=normalize(h);target=set(centered);size=shape_size(target);n=len(h)
    forms=orientations(target);known={forms[0]}
    items=[(True,option_view(forms,dim,heights[i],centered))]
    # At the top levels the changes preserve the bounding box; in the final
    # round every distractor also has the same number of cubes in each layer.
    for j in range(5):
        for attempt in range(600):
            if j<near_counts[i]:
                old=rng.choice(sorted(target));base=target-{old}
                positions=(set.union(*(set(neighbors(p)) for p in base))-target)
                positions={p for p in positions if all(0<=p[a]<size[a] for a in axes)
                           and (i<9 or p[2]==old[2])}
                if not positions:continue
                c=base|{rng.choice(sorted(positions))}
                if not connected(c) or shape_size(c)!=size:continue
            else:
                c=grow(box,n)
                if shape_size(c)[2]!=heights[i]:continue
            forms=orientations(c)
            if forms[0] in known:continue
            known.add(forms[0]);items.append((False,option_view(forms,dim,heights[i])))
            break
        else:return None
    return items

def generate():
    used=set();rows=[];slots=list('ABCDEF'*17)[:100];rng.shuffle(slots)
    first_a=slots.index('A')
    slots[0],slots[first_a]=slots[first_a],slots[0]
    for group in range(1,11):
        for i,dim in enumerate(dimensions):
            box=set(product(*(range(v) for v in dim)))
            for _ in range(80):
                h,key=make_hole(i,dim,box,used);items=choices(h,i,dim,box)
                if items:break
            else:raise ValueError(('no choices',group,i))
            used.add(key);idx=len(rows);answer=slots[idx]
            correct,*wrong=items;rng.shuffle(wrong);wrong.insert(ord(answer)-65,correct)
            rows.append(dict(id=f'P{idx+1:03}',reviewId=f'SP-{idx+1:03}',set=group,round=i+1,
                difficulty='easy' if i<3 else 'medium' if i<7 else 'hard',family=f'第 {group} 組・第 {i+1} 題',
                kind='rotatable_notch',target=dim,volume=len(h),missing=sorted(h),layers=heights[i],
                choices=[dict(id=chr(65+j),cells=v,correct=ok) for j,(ok,v) in enumerate(wrong)],correctId=answer,
                progressionVersion=2))
        print('Set',group,flush=True)
    for q in rows:distinguish_choices(q)
    return dict(bankVersion=1,gameId='solid_puzzle',camera=dict(projection='orthographic',azimuthDegrees=45,elevationDegrees=30,orbitStepDegrees=90),questions=rows)
if __name__=='__main__':
    out=Path(__file__).with_name('solid_puzzle.json')
    out.write_text(json.dumps(generate(),ensure_ascii=False,separators=(',',':')).replace('},{"id":"P','},\n{"id":"P')+'\n',encoding='utf8')
