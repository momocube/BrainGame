"""Bake offline images from export-reviewed-cubes.mjs; run from the project root."""
from pathlib import Path
from concurrent.futures import ProcessPoolExecutor
import pymupdf
from PIL import Image

def bake(folder):
    dest = Path('public/spatial-bank/v2/cube_count') / folder.name
    for a in range(4):
        for e in range(4):
            name = f'v{a}-{e}'
            with pymupdf.open(folder / (name + '.svg')) as doc:
                pix = doc[0].get_pixmap(matrix=pymupdf.Matrix(1.5, 1.5), alpha=True)
                assert (pix.width, pix.height) == (660,432)
                im = pix.pil_image()
                im.quantize(colors=128,method=Image.Quantize.FASTOCTREE,dither=Image.Dither.NONE).save(dest / (name + '.png'), compress_level=5)

if __name__ == '__main__':
    folders = sorted(Path('tmp/reviewed-cubes').glob('CC-*'))
    assert len(folders) == 100
    with ProcessPoolExecutor(max_workers=6) as pool:
        list(pool.map(bake,folders))
    print('Saved 1,600 cube views')
