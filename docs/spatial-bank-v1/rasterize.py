"""Rasterize the authored vectors offline. No graphics library is shipped with the game."""
from pathlib import Path
from concurrent.futures import ProcessPoolExecutor
import pymupdf as pdf
from PIL import Image
import io
root=Path(__file__).resolve().parents[2]
src=root/'tmp/spatial-source'
dest=root/'public/spatial-bank/v1'
def bake(folder):
    count=0
    for f in folder.glob('*.svg'):
        with pdf.open(stream=f.read_bytes(),filetype='svg') as doc:
            m=2 if f.stem.startswith('piece-') else 1.5
            pix=doc[0].get_pixmap(matrix=pdf.Matrix(m,m),alpha=True)
            # Pillow quantizes the flat artwork, keeping game assets small.
            im=Image.open(io.BytesIO(pix.tobytes('png'))).convert('RGBA')
            im.quantize(colors=128,method=Image.Quantize.FASTOCTREE,dither=Image.Dither.NONE).save(dest/f.relative_to(src).with_suffix('.png'),compress_level=5)
            count+=1
    return count
if __name__=='__main__':
    with ProcessPoolExecutor(max_workers=6) as pool:
        groups=list(pool.map(bake, sorted(src.glob('*/*')),chunksize=2))
    assert len(groups)==200 and sum(groups)==5400,(len(groups),sum(groups))
    print('Rendered 5400 PNG files in 200 question folders.')

