"""Validate every delivered audio file and package the 27-item jazz audition."""
from pathlib import Path
import csv, hashlib, importlib.util, json, shutil, subprocess, zipfile
import numpy as np
from scipy.io import wavfile

ROOT=Path(__file__).resolve().parents[2]
OUT=ROOT/'output/audio/jazz-lobby-v1'
WORK=ROOT/'output/audio/jazz-lobby-v1-work'
SR=48000

def run(args):
    r=subprocess.run(args,capture_output=True,text=True,encoding='utf-8',errors='replace')
    if r.returncode:raise RuntimeError(r.stderr)
    return r

def measure(p):
    r=run(['ffmpeg','-hide_banner','-i',str(p),'-af',
           'loudnorm=I=-20:TP=-2:LRA=11:print_format=json','-f','null','-'])
    return json.JSONDecoder().raw_decode(r.stderr[r.stderr.rfind('{'):])[0]

def read(p):
    data=subprocess.run(['ffmpeg','-v','error','-i',str(p),'-f','f32le','-'],capture_output=True,check=True).stdout
    return np.frombuffer(data,np.float32).reshape(-1,2)

meta=json.loads((WORK/'production-metadata.json').read_text(encoding='utf-8'))
timeline=json.loads((WORK/'preview-timelines.json').read_text(encoding='utf-8'))
expected={*(f'B{i:02}' for i in range(1,6)),*(f'S{i:02}' for i in range(1,15)),*(f'G{i:02}' for i in range(1,9))}
assert {m['id'] for m in meta}==expected and len(meta)==27
assert len(list((OUT/'midi').glob('*.mid')))==27
for m in meta:
    for ext in ['.wav','.mp3']:assert (OUT/(m['stem']+ext)).exists()

# Level-matched audition: change of rhythm / instrumentation remains audible without a loudness trick.
old=ROOT/'public/audio/B03.wav'
if not old.exists():
    provenance=json.loads((ROOT/'public/audio/provenance.json').read_text(encoding='utf-8'))
    candidate=next(x for x in provenance if x['id']=='B03')
    old=ROOT/'public/audio'/candidate.get('source','')
if not old.exists():
    old=Path.home()/'Documents/ChatGPT/腦力競賽/output/audio/tech-puzzle-bgm-set-v1/B03_Lobby_TechPuzzle_96bpm_80s_LOOP_v1.wav'
new=OUT/(next(m for m in meta if m['id']=='B03')['stem']+'.wav')
ab=np.zeros((35*SR,2),np.float32)
abinfo=[]
for p,start,seconds in [(old,0,12),(new,13,22)]:
    x=read(p)[:seconds*SR].copy()
    temp=WORK/('ab-'+str(start)+'.wav');wavfile.write(temp,SR,x)
    meter=measure(temp);gain=min(-20-float(meter['input_i']),-3-float(meter['input_tp']))
    x*=10**(gain/20);n=round(.03*SR)
    x[:n]*=np.linspace(0,1,n)[:,None];x[-round(.6*SR):]*=np.linspace(1,0,round(.6*SR))[:,None]
    ab[start*SR:(start+seconds)*SR]=x
    abinfo.append(dict(source=str(p),start=start,seconds=seconds,applied_gain_db=gain))
wavfile.write(WORK/'ab.float.wav',SR,ab)
run(['ffmpeg','-y','-v','error','-i',str(WORK/'ab.float.wav'),'-c:a','libmp3lame','-b:a','192k',str(OUT/'03_AB_Lobby_OldThenJazz_35s_v1.mp3')])

rows=[];masters=[];byname={m['stem']:m for m in meta}
for p in sorted(OUT.iterdir()):
    if p.suffix not in ['.wav','.mp3']:continue
    probe=json.loads(run(['ffprobe','-v','error','-show_entries',
        'stream=sample_rate,channels,bits_per_raw_sample,codec_name','-of','json',str(p)]).stdout)['streams'][0]
    x=read(p);duration=len(x)/SR;peak=float(np.max(abs(x)));rms=float(np.sqrt(np.mean(x.astype(float)**2)))
    assert np.isfinite(x).all() and 1e-5<peak<.99 and rms>1e-5,p.name
    assert probe['sample_rate']=='48000' and probe['channels']==2,p.name
    if p.suffix=='.wav':assert probe['bits_per_raw_sample']=='24',p.name
    m=byname.get(p.stem);is_timed='53s_TIMED' in p.stem
    exp=m['seconds'] if m else 53 if is_timed else 104 if p.name.startswith('00_') else 44 if p.name.startswith('02_') else 35 if p.name.startswith('03_') else None
    if exp is not None:assert abs(duration-exp)<=1/SR+.00001,(p.name,duration,exp)
    row=dict(id=m['id'] if m else 'B02_TIMED' if is_timed else 'PREVIEW',
             title=m['title'] if m else '開場53秒配時' if is_timed else '試聽剪輯',file=p.name,
             seconds=round(duration,6),sample_rate=SR,channels=2,format='WAV PCM 24-bit' if p.suffix=='.wav' else 'MP3 192kbps',
             loop=bool(m and m['loop']),bpm=m.get('bpm','') if m else '',
             peak_dbfs=round(20*np.log10(peak),3),rms_dbfs=round(20*np.log10(rms),3),
             sha256=hashlib.sha256(p.read_bytes()).hexdigest())
    rows.append(row)
    if m and p.suffix=='.wav':
        active=np.flatnonzero(np.max(abs(x),axis=1)>peak*.015)
        assert len(active)>0
        onset=active[0]/SR
        detail=dict(id=m['id'],seconds=duration,onset_seconds=onset,peak_dbfs=row['peak_dbfs'],
                    dc_offset=float(abs(x.mean(axis=0)).max()))
        if m['loop']:
            seam=float(abs(x[0]-x[-1]).max());assert seam<.0001,(p.name,seam)
            meter=measure(p)
            assert float(meter['input_tp'])<=-2.2,(p.name,meter)
            detail.update(loop_seam_delta=seam,integrated_lufs=float(meter['input_i']),true_peak_dbtp=float(meter['input_tp']),
                          stereo_correlation=float(np.corrcoef(x[::20].T)[0,1]))
            # Full-bar length, and no accidental long silence in a rhythm-driven loop.
            assert abs(duration-m['bars']*240/m['bpm'])<1/SR+.00001
            windows=x[:len(x)//12000*12000].reshape(-1,12000,2)
            min_rms=float(np.sqrt(np.mean(windows.astype(float)**2,axis=(1,2))).min())
            assert min_rms>.0002,(m['id'],min_rms)
            detail['minimum_quarter_second_rms']=min_rms
        else:
            assert m['min_seconds']<=duration<=m['max_seconds']
            assert onset<=.02,(m['id'],onset)
            assert max(abs(x[0]).max(),abs(x[-1]).max())<.00001
        masters.append(detail)
    print('CHECKED',p.name,flush=True)
assert len(rows)==60,len(rows)

with (OUT/'05_AssetManifest_27Items.csv').open('w',encoding='utf-8-sig',newline='') as f:
    w=csv.DictWriter(f,fieldnames=rows[0].keys());w.writeheader();w.writerows(rows)
report=dict(status='passed',unique_items=27,bgm_count=5,sfx_count=22,audio_files=60,midi_files=27,
            sample_rate=SR,channels=2,masters=masters,assets=rows,preview_timelines=timeline,
            ab_comparison=abinfo,listening_status='awaiting_user_audition',
            scope='Offline decoded-audio checks; not a human listening or physical venue test.')
(OUT/'06_TechnicalQA.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')

license_source=WORK/'tools/GeneralUser-GS-LICENSE.txt'
shutil.copy2(license_source,OUT/'07_GeneralUser-GS-LICENSE.txt')
shutil.copy2(WORK/'requirements-source.txt',OUT/'08_PlanningAudioChecklist_snapshot.txt')
provenance=dict(composition='Original note sequences, arrangements and cue designs written for 704 on 2026-12-02',
    style_brief='Upbeat lobby jazz: piano/Rhodes, walking acoustic bass, syncopation, ride/snare, original melodies',
    reference_usage='TETR.IO was a user-specified mood reference. No TETR.IO melodies, audio or assets were downloaded or reused.',
    sound_bank=dict(name='GeneralUser GS',author='S. Christian Collins',sha256=hashlib.sha256((WORK/'tools/GeneralUser-GS.sf2').read_bytes()).hexdigest(),
        source='https://github.com/mrbumpy409/GeneralUser-GS',license_file='07_GeneralUser-GS-LICENSE.txt',
        usage='Author permits private/commercial music creation; original license also records uncertainty about historical sample provenance.'),
    renderer=dict(name='FluidSynth',version='2.6.3',source='https://github.com/FluidSynth/fluidsynth/releases/tag/v2.6.3'),
    planning_document_id='1b3vwsuJG_N8bL_FMtzgHY8n-HXtQtILMxB-b0mO20Lg',
    planning_document_modified_time='2026-12-02T07:10:19.863Z',
    generated_with='scripts/audio/create-jazz-lobby-set.py',verification='scripts/audio/verify-jazz-lobby-set.py',
    delivered='Rendered music, SFX and editable MIDI; the SoundFont and renderer binaries are not included in the delivery zip.')
(OUT/'09_Provenance.json').write_text(json.dumps(provenance,ensure_ascii=False,indent=2),encoding='utf-8')

lines=['# 704 腦力競賽｜輕快大廳爵士試聽套組 v1','',
 '製作日期：2026-12-02。依企劃書「音樂音效」完整版，5 首 BGM＋14 種共用音效＋8 種遊戲專用音效，共 27 項全部重新製作。',
 '本套為風格試聽版，尚未替換遊戲內音訊。','',
 '## 建議先聽','',
 '- `00_ListenFirst_5BGM_JazzLobby_v1.mp3`：1:44，先從大廳開始。',
 '- `01_ListenFirst_22SFX_JazzLobby_v1.mp3`：全部 22 種音效，逐項獨立試聽。',
 '- `02_InContext_JazzLobby_44s_v1.mp3`：44 秒，加入／轉盤／倒數／作答／結算與音樂搭配。',
 '- `03_AB_Lobby_OldThenJazz_35s_v1.mp3`：0–12 秒舊版，13–35 秒新版；兩段先依響度量測盡量匹配到 -20 LUFS，再做短淡入淡出。','',
 '五首總覽時間：00:00 B03 大廳、00:21 B01 待機、00:42 B02 開場、01:03 B04 遊戲、01:24 B05 大結算。','',
 '## 背景音樂','',
 '| ID | 情境 | BPM | 長度 | 編曲 |','|---|---|---:|---:|---|']
for m in meta:
    if m['loop']:lines.append(f"| {m['id']} | {m['title']} | {m['bpm']} | {m['seconds']:.3f} 秒 | {m['description']} |")
lines+=['','五首全為無人聲、完整小節循環。鋼琴／電鋼琴與真實樂器採樣音色搭配行進低音、切分節奏、ride 與短鼓點；旋律、和聲編排和音符均為本次原創。B04 由八款遊戲共用。',
 'B02 另附 `B02_OpeningSafety_JazzLobby_53s_TIMED_v1`：0–2 秒安靜、2–7 秒 Logo、7–17 秒介紹、17–35／35–53 秒兩頁安全須知。安全頁主動降低音量，結尾淡出。此配時版不可循環；正式接入仍優先使用循環版配合暫停／略過控制。','',
 '## 音效與觸發','', '| ID | 用途 | 秒數 | 觸發規則 |','|---|---|---:|---|']
for m in meta:
    if not m['loop']:lines.append(f"| {m['id']} | {m['title']} | {m['seconds']:.2f} | {m['trigger']} |")
lines+=['','音效總覽時間軸：','']
for t in timeline['sfx']:lines.append(f"- {t['at']:05.2f} 秒：{t['id']}")
lines+=['','## 格式與接入','',
 '- 每項均提供 WAV 48 kHz／24-bit／立體聲母檔，以及 MP3 192 kbps 試聽檔。27 個對應 MIDI 保存在 `midi/`，可調整編曲；音色與音量需配合原音源。',
 '- 精確循環與短音效使用 WAV；MP3 有編碼延遲／播放器差異，不能保證所有播放器無縫。循環母檔無整曲淡入淡出，切場交由播放程式處理。',
 '- 保留各素材音量層級：短操作音輕、開始／結果提示清楚。不要將全部檔案各自正規化為相同峰值。',
 '- 多人同類操作以 80–150 ms 合併；全場倒數一份；S05 依格位切換，S07 依每秒排程。G06 固定音高；G08 取代最後一次 G07。',
 '- 小結算壓低 B04 配 S13；S14 配合獎盃正式進場，接 B05，不將 400 ms／700 ms 畫面轉場延遲硬寫進音檔。',
 '- 暫停／換題／退出需取消待播事件；音訊整合邏輯仍由既有遊戲負責，本次沒有更動遊戲程式。','',
 '## 來源與驗證','',
 '參考使用者描述的大廳爵士氣氛，未擷取或重製 TETR.IO 歌曲。這版使用 GeneralUser GS 樂器採樣音源搭配 FluidSynth 演奏原創 MIDI，並含自行合成的翻牌／低頻噪音。並非全部聲音由振盪器從零合成。',
 'GeneralUser GS 作者 S. Christian Collins 允許私人及商業音樂製作；完整授權也註明部分歷史採樣來源的不確定性，原文隨附。本套不將第三方音源宣稱為自有錄音或無版權素材。來源與雜湊見 `09_Provenance.json`。',
 '已檢查全部 60 個音檔可解碼、48 kHz／雙聲道、預期長度、非靜音與無削波；27 項種類齊全、22 種音效均符合企劃長度、5 首 WAV 循環端點與整小節長度通過。MIDI 數量 27。詳細響度／峰值／雜湊見 CSV 和 QA JSON。',
 '技術檢查不代表人耳聽感或現場驗收。仍請以試聽決定風格，並在實體喇叭確認長時間聆聽及多人音效的清晰度。','',
 '## 再製','',
 '專案腳本：`scripts/audio/create-jazz-lobby-set.py`、`scripts/audio/verify-jazz-lobby-set.py`。',
 '需 Python numpy／scipy、ffmpeg／ffprobe，及工作資料夾內的 GeneralUser-GS.sf2 與 FluidSynth 2.6.3 Windows x64。先執行製作腳本，再執行驗證腳本。音源下載來源與 SHA-256 已記錄在來源 JSON。']
(OUT/'04_README_爵士試聽與完整清單.md').write_text('\n'.join(lines)+'\n',encoding='utf-8-sig')

archive=OUT.parent/'704_JazzLobby_27Items_v1.zip'
with zipfile.ZipFile(archive,'w',zipfile.ZIP_DEFLATED,compresslevel=5) as z:
    for p in sorted(OUT.rglob('*')):
        if p.is_file():z.write(p,Path(OUT.name)/p.relative_to(OUT))
with zipfile.ZipFile(archive) as z:
    assert z.testzip() is None
    expected_files={str(Path(OUT.name)/p.relative_to(OUT)).replace('\\','/') for p in OUT.rglob('*') if p.is_file()}
    assert set(z.namelist())==expected_files
    for info in z.infolist():
        original=OUT.parent/Path(info.filename)
        assert hashlib.sha256(z.read(info)).hexdigest()==hashlib.sha256(original.read_bytes()).hexdigest()
print(json.dumps(dict(status='passed',items=27,audio_files=len(rows),files=len(expected_files),
    zip=str(archive),zip_bytes=archive.stat().st_size,masters=masters),ensure_ascii=False,indent=2))
