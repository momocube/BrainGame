"""Rebuild the deterministic five-round number-grid bank (100 different boards)."""
import json
import random
from pathlib import Path

SPECS = [(3, 3, 4, 8, 2, 4), (4, 3, 6, 10, 3, 5), (4, 4, 8, 13, 4, 7),
         (5, 4, 10, 16, 5, 8), (5, 5, 12, 20, 6, 10)]
rng = random.Random(7040048)
bank = []
for level, (cols, rows, low, high, few, many) in enumerate(SPECS, 1):
    pool = []
    while len(pool) < 20:
        cells = [rng.randrange(1, 7) for _ in range(rows * cols)]
        target = rng.randint(low, high)
        # Sum the actual cells, independently of the runtime solver.
        boxes = [(x, y, r, b) for y in range(rows) for x in range(cols)
                 for b in range(y+1, rows+1) for r in range(x+1, cols+1)
                 if sum(cells[cy*cols+cx] for cy in range(y,b) for cx in range(x,r)) == target]
        sizes = {(r-x, b-y) for x,y,r,b in boxes}
        if not (few <= len(boxes) <= many and len(sizes) >= 2 and any(w != h for w,h in sizes)):
            continue
        if level >= 2 and not any(w > 1 and h > 1 for w,h in sizes):
            continue
        if not any(max(x,X) < min(r,R) and max(y,Y) < min(b,B)
                   for i,(x,y,r,b) in enumerate(boxes) for X,Y,R,B in boxes[i+1:]):
            continue
        if any(q['cells'] == cells for q in bank + pool):
            continue
        pool.append(dict(id=f'SG{level}-{len(pool)+1:02d}', round=level, cols=cols, rows=rows,
                         targetSum=target, cells=cells, count=len(boxes)))
    bank.extend(pool)
out = Path(__file__).resolve().parents[2] / 'config' / 'sum-grid-bank.v1.json'
out.write_text('{"version":1,"questions":[\n' + ',\n'.join(json.dumps(q, separators=(',', ':')) for q in bank) + '\n]}\n', encoding='utf8')
