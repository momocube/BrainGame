"""Build the fixed Rectangle Detective bank. All signatures use the drawn edges."""
import json
import random
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RNG = random.Random(70443)
# round, tier, label, family, pool size, permitted answer range, possible merged rooms
SPECS = [
    (2, 'easy', '初級', '缺角', 24, 37, 50, (0, 1)),
    (3, 'medium', '中級', 'L 形', 25, 51, 65, (0, 2)),
    (4, 'advanced', '進階', '階梯形', 25, 66, 80, (0, 2)),
    (5, 'expert', '挑戰', '混合大小格', 25, 81, 99, (2, 5)),
]


def make_tiles(round_no, merges):
    w, h = RNG.randint(3, 7), RNG.randint(3, 6)
    if round_no == 2:
        cut_w, cut_h = RNG.randint(1,min(w-1,3)), RNG.randint(1,min(h-1,2))
        widths = [w-cut_w]*cut_h + [w]*(h-cut_h)
    elif round_no == 3:
        cut_h, upright = RNG.randint(2, h-1), RNG.randint(1, w-2)
        widths = [upright]*cut_h + [w]*(h-cut_h)
    else:
        widths = sorted(RNG.choices(range(2, w+1), k=h-1) + [w])
        if round_no == 4 and len(set(widths)) < 3:
            return None
    cells = [['#' if x < widths[y] else '.' for x in range(w)] for y in range(h)]
    for label in 'abcde'[:RNG.randint(*merges)]:
        shapes = [(2,1),(1,2)] if round_no < 5 else [(2,1),(1,2),(2,2),(1,3),(3,1)]
        cw, ch = RNG.choice(shapes)
        placements = [(x,y) for y in range(h-ch+1) for x in range(w-cw+1)
                      if all(cells[j][i] == '#' for j in range(y,y+ch) for i in range(x,x+cw))]
        if not placements:
            return None
        x,y = RNG.choice(placements)
        for j in range(y,y+ch):
            for i in range(x,x+cw):
                cells[j][i] = label
    return cells


def geometry(cells):
    rows, cols = len(cells), len(cells[0])
    def tile(x,y):
        return cells[y][x] if 0 <= x < cols and 0 <= y < rows else '.'
    def edge(a,b):
        return '1' if a != b or a == '#' else '0'
    h = [''.join(edge(tile(x,y-1),tile(x,y)) for x in range(cols)) for y in range(rows+1)]
    v = [''.join(edge(tile(x-1,y),tile(x,y)) for x in range(cols+1)) for y in range(rows)]
    return h,v


def signature(cells):
    variants = []
    for _ in range(4):
        for shape in [cells, [row[::-1] for row in cells]]:
            h,v = geometry(shape)
            variants.append('/'.join(h)+'|'+ '/'.join(v))
        cells = [list(row) for row in zip(*cells[::-1])]
    return min(variants)


def count(h,v):
    # Enumerate by width/height independently of the game's scanline algorithm.
    rows, cols = len(v), len(h[0])
    total = squares = 0
    for w in range(1,cols+1):
        for height in range(1,rows+1):
            for y in range(rows-height+1):
                for x in range(cols-w+1):
                    if ('0' not in h[y][x:x+w] and '0' not in h[y+height][x:x+w] and
                        all(v[j][x] == v[j][x+w] == '1' for j in range(y,y+height))):
                        total += 1
                        squares += w == height
    return total,squares


def record(round_no,tier,label,family,edges,total,squares):
    h,v = edges
    return dict(round=round_no,tier=tier,level=label,mapName=family,cols=len(h[0]),rows=len(v),
                horizontal=h,vertical=v,total=total,squares=squares)


def main():
    first = [list('###') for _ in range(3)]
    edges = geometry(first)
    chosen = [record(1,'warmup','暖身','九宮格',edges,*count(*edges))]
    used = {signature(first)}
    for rnd,tier,label,family,size,lo,hi,merges in SPECS:
        scores, outlines = Counter(), Counter()
        pool = []
        for attempt in range(120000):
            tiles = make_tiles(rnd,merges)
            if not tiles:
                continue
            outline = tuple(sum(c != '.' for c in row) for row in tiles)
            if outlines[outline] >= 5:
                continue
            edges = geometry(tiles)
            total,squares = count(*edges)
            if not lo <= total <= hi or scores[total] >= 4:
                continue
            key = signature(tiles)
            if key in used:
                continue
            used.add(key)
            scores[total] += 1
            outlines[outline] += 1
            pool.append(record(rnd,tier,label,family,edges,total,squares))
            if len(pool) == size:
                break
        if len(pool) != size:
            raise ValueError((tier,len(pool)))
        chosen.extend(sorted(pool,key=lambda p:(p['total'],p['rows'],p['cols'],p['horizontal'],p['vertical'])))
    for i,q in enumerate(chosen,1):
        q['id'] = f'R{i:03d}'
    path = ROOT / 'config' / 'rectangle-bank.v1.json'
    data = ',\n'.join('    '+json.dumps(q,ensure_ascii=False,separators=(',',':')) for q in chosen)
    path.write_text('{"version":1,"questions":[\n'+data+'\n]}\n',encoding='utf8')
    print(f'{len(chosen)} unique diagrams, categorized:',dict(Counter(q['tier'] for q in chosen)))


if __name__ == '__main__':
    main()
