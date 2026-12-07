"""Generate the venue's 100-question mix; unchanged questions keep their v1 IDs."""
import json
import random
from collections import Counter
from build_bank import ROOT, count, geometry, record

rng = random.Random(70446)
folder = ROOT / 'config'
legacy = json.loads((folder / 'rectangle-bank.v1.json').read_text(encoding='utf8'))['questions']


def candidate(family):
    w, h = rng.randint(4, 8), rng.randint(3, 7)
    left = rng.randint(1, w-2)
    right = rng.randint(left+1, w-1)
    top = rng.randint(1, h-2)
    bottom = rng.randint(top+1, h-1)
    def included(x, y):
        if family == 'U': return y >= bottom or not left <= x < right
        if family == 'T': return y < top or left <= x < right
        if family == 'X': return top <= y < bottom or left <= x < right
        return True
    cells = [['#' if included(x,y) else '.' for x in range(w)] for y in range(h)]
    triangle = family == 'TR'
    # Merge adjacent complete rooms only. Boundary pieces stay attached to the outline.
    for label in 'abcde'[:rng.randrange(1 if family=='X' else 0, 6)]:
        dx, dy = rng.choice([(2,1),(1,2),(2,2)])
        spots = [(x,y) for y in range(h-dy+1) for x in range(w-dx+1)
                 if (not triangle or (x+dx)*h <= y*w) and
                 all(cells[j][i]=='#' for j in range(y,y+dy) for i in range(x,x+dx))]
        if not spots: break
        x,y = rng.choice(spots)
        for j in range(y,y+dy): cells[j][x:x+dx] = [label]*dx
    hor, ver = geometry(cells)
    if triangle:
        # Whole unit segments inside the right triangle. Only these can form
        # rectangle sides. The renderer finishes fractional grid lines at the hypotenuse.
        hor = [''.join(c if (x+1)*h<=y*w else '0' for x,c in enumerate(row)) for y,row in enumerate(hor)]
        ver = [''.join(c if x*h<=y*w else '0' for x,c in enumerate(row)) for y,row in enumerate(ver)]
    return hor,ver


def signature(h,v,triangle):
    edges = [((x,y),(x+1,y)) for y,row in enumerate(h) for x,c in enumerate(row) if c=='1']
    edges += [((x,y),(x,y+1)) for y,row in enumerate(v) for x,c in enumerate(row) if c=='1']
    if triangle: edges.append(((0,0),(len(h[0]),len(v))))
    keys = []
    for swap in (False, True):
        for sx,sy in [(1,1),(1,-1),(-1,1),(-1,-1)]:
            segments = [[(sx*(y if swap else x),sy*(x if swap else y)) for x,y in pair] for pair in edges]
            ox = min(x for pair in segments for x,y in pair)
            oy = min(y for pair in segments for x,y in pair)
            keys.append(tuple(sorted(tuple(sorted((x-ox,y-oy) for x,y in pair)) for pair in segments)))
    return min(keys)


def main():
    questions = [legacy[0]]
    used = {signature(q['horizontal'],q['vertical'],False) for q in legacy}
    for rnd,tier,level,kind,name,size,lo,hi in [
        (2,'easy','初級','U','U 字形',24,37,50),
        (3,'medium','中級','TR','直角三角形',25,51,65),
        (4,'advanced','進階','T','T 字形',13,66,80),
        (5,'expert','挑戰','X','十字形',13,81,99)
    ]:
        pool = [q for q in legacy if q['round']==rnd][1::2] if rnd>=4 else []
        scores = Counter(q['total'] for q in pool)
        for attempt in range(50000):
            edges = candidate(kind)
            total,squares = count(*edges)
            if not lo<=total<=hi or scores[total]>=4: continue
            key = signature(*edges,kind=='TR')
            if key in used: continue
            used.add(key)
            item = record(rnd,tier,level,name,edges,total,squares)
            if kind=='TR': item['outline']='right-triangle'
            n = sum(q['mapName']==name for q in pool)+1
            item['id'] = f'{kind}{n:02d}'
            pool.append(item)
            scores[total] += 1
            if n==size: break
        else: raise RuntimeError(f'Insufficient {name} questions.')
        questions.extend(sorted(pool,key=lambda q:(q['total'],q['id'])))
    assert len(questions)==100
    out = ',\n'.join('  '+json.dumps(q,ensure_ascii=False,separators=(',',':')) for q in questions)
    (folder/'rectangle-bank.v2.json').write_text('{"version":2,"questions":[\n'+out+'\n]}\n',encoding='utf8')
    print(dict(Counter(q['mapName'] for q in questions)))


if __name__=='__main__':
    main()
