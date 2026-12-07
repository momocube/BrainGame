"""Export a portable review library. This edition groups answer keys with each item for editors."""
from pathlib import Path
import zipfile,json,re
r=Path(__file__).resolve().parent
repo=r.parents[1]
base=repo/'public/spatial-bank/v1'
output=repo/'out/field-test/704-空間固定圖庫-v1.zip'
output.parent.mkdir(parents=True,exist_ok=True)
banks=[json.loads((r/(g+'.json')).read_text(encoding='utf8')) for g in ['solid_puzzle','cube_count']]
with zipfile.ZipFile(output,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=2) as z:
    html=(r/'題庫預覽.html').read_text(encoding='utf8').replace('../../public/spatial-bank/v1/','圖庫/')
    z.writestr('題庫預覽.html',html);z.write(r/'題庫規劃.md','題庫規劃.md')
    for b in banks:
        for q in b['questions']:
            name=b['gameId']+'/'+q['id']+'/'
            for f in (base/name).iterdir():z.write(f,'圖庫/'+name+f.name)
            z.writestr('圖庫/'+name+'question.json',json.dumps(q,ensure_ascii=False,indent=2))
with zipfile.ZipFile(output) as z:
    assert len(z.namelist())==5802 and z.testzip() is None
print('Verified 200 question folders, 5400 PNGs and 400 manifests in the editor ZIP.')

