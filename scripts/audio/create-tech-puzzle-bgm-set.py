"""704 original techno-puzzle BGM set v1. Four new compositions plus preserved B03.
No external recordings/samples. Offline numpy synthesis; ffmpeg WAV/MP3 export.
"""
from pathlib import Path
import ast, csv, hashlib, json, shutil, subprocess
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/"output/audio/tech-puzzle-bgm-set-v1"
WORK=ROOT/"output/audio/tech-puzzle-bgm-set-v1-work"
OUT.mkdir(parents=True,exist_ok=True);WORK.mkdir(parents=True,exist_ok=True)
SR=48000
rng=np.random.default_rng(70405)
# Reuse only pure synthesis function definitions, without rerunning the v1 generator.
tree=ast.parse((ROOT/"scripts/create-tech-puzzle-audio.py").read_text(encoding="utf-8"))
helpers={"freq","time","edge","tone","stereo","put","noise","kick","hat","rim","command"}
exec(compile(ast.Module(body=[n for n in tree.body if isinstance(n,ast.FunctionDef) and n.name in helpers],type_ignores=[]),"<synthesis-functions>","exec"))

def airy(m,d):
    t=time(d);p=2*np.pi*freq(m)*t
    return edge((np.sin(p)+.24*np.sin(p*1.002)+.12*np.sin(2*p)+.04*np.sin(3*p))*.65,min(1.6,d/4),min(1.8,d/3))
def softkeys(m,d):
    t=time(d);p=2*np.pi*freq(m)*t
    return edge((np.sin(p)+.22*np.sin(2*p)*np.exp(-t/.25)+.08*np.sin(3*p)*np.exp(-t/.1))*np.exp(-t/.55),.008,.12)
def echo(buf,x,at,gain,pan,beat,circular=True):
    put(buf,x,at,gain,pan,circular)
    for delay,lev,p in [(.75*beat,.17,-pan),(1.5*beat,.075,pan),(.079,.06,-.6),(.127,.05,.6)]:
        put(buf,x,at+delay,gain*lev,p,circular)
def padchord(buf,notes,start,duration,gain):
    for i,m in enumerate(notes):
        put(buf,airy(m,duration),start,gain,(i/(len(notes)-1)-.5)*1.3,True)
def melody(buf,notes,beats,at,beat,gain,instrument="keys"):
    for i,(n,b) in enumerate(zip(notes,beats)):
        x=softkeys(n,1.5) if instrument=="keys" else tone(n,1.25,"mallet")
        echo(buf,x,at+b*beat,gain,[-.18,.16,0,.2,-.12][i%5],beat)
def compose(kind):
    global rng
    bpm={"B01":80,"B02":80,"B04":96,"B05":100}[kind]
    bars={"B01":32,"B02":32,"B04":48,"B05":40}[kind]
    beat=60/bpm;barsec=4*beat;dur=bars*barsec
    a=np.zeros((round(dur*SR),2));rng=np.random.default_rng(70400+int(kind[1:]))
    if kind=="B01":
        chords=[[62,66,69,73,76],[55,59,62,66,69],[59,62,66,69,73],[57,61,64,69,71]]
        roots=[38,43,35,45]
        phrases=[[78,76,73],[74,78,81],[73,74,78],[76,73,69]]
        for bar in range(bars):
            ci=(bar%16)//4;section=bar//16;at=bar*barsec
            if bar%4==0:
                padchord(a,chords[ci],at,4*barsec+2,.045)
                put(a,airy(roots[ci],4*barsec+1),at,.065,0,True)
                melody(a,phrases[ci],[2,7,12],at,beat,.09 if section==0 else .073)
            if bar%2==0:
                for i,b in enumerate([.75,2.5]):
                    echo(a,tone(chords[ci][(bar+i)%5]+12,1,"pluck"),at+b*beat,.032,(-.4 if i else .4),beat)
            if section==1 and bar%4==2:
                echo(a,tone(chords[ci][4]+12,1.5,"bell"),at+beat,.035,.3,beat)
    elif kind=="B02":
        chords=[[55,59,62,66,69],[60,64,67,71,74],[52,55,59,62,66],[57,62,66,69,74]]
        roots=[43,36,40,38]
        phrases=[[74,78,79,78,74],[76,79,83,81,79],[78,74,71,74,78],[76,74,69,74,78]]
        for bar in range(bars):
            ci=(bar%8)//2;section=bar//8;at=bar*barsec
            if bar%2==0:
                padchord(a,chords[ci],at,2*barsec+1.5,.035)
                melody(a,phrases[ci],[0,1.5,3,4.5,6.5],at,beat,.105 if section in [0,3] else .07)
            for b in [0,2.5]:
                put(a,tone(roots[ci],.9,"bass"),at+b*beat,.14 if b==0 else .07,0,True)
            for j,b in enumerate([.5,1.75,3]):
                echo(a,softkeys(chords[ci][(j+bar)%5]+12,.8),at+b*beat,.035,(-.3 if j%2 else .3),beat)
            if section in [0,3]:
                put(a,kick(),at,.12,0,True)
                for b in [1.5,3.5]:put(a,hat(),at+b*beat,.022,.25,True)
    elif kind=="B04":
        chords=[[59,62,66,69,73],[55,59,62,66,69],[52,55,59,62,66],[54,57,61,64,68]]
        roots=[35,43,40,42]
        phrases=[[73,74,78,73],[74,71,69,66],[71,74,78,74],[73,69,68,66]]
        for bar in range(bars):
            ci=(bar%8)//2;section=bar//8;at=bar*barsec
            if bar%2==0:padchord(a,chords[ci],at,2*barsec+1,.026)
            # A steady, low-profile puzzle pulse; variation never accelerates a timer.
            for b,n,g in [(0,roots[ci],.20),(1.5,roots[ci],.09),(2.5,roots[ci]+12,.095),(3.5,roots[ci]+7,.065)]:
                put(a,tone(n,.55,"bass"),at+b*beat,g,0,True)
            seq=[0,2,4,1,3,2]
            steps=[.25,.75,1.5,2.25,2.75,3.5]
            if section==3:steps=steps[::2];seq=seq[::2]
            for j,b in enumerate(steps):
                echo(a,tone(chords[ci][seq[j]]+12,.65,"pluck"),at+b*beat,.052,(-.3 if j%2 else .3),beat)
            if bar%4==0:
                melody(a,phrases[ci],[1,4.5,8,12.5],at,beat,.057,"mallet")
            for b in [0,2]:put(a,kick(),at+b*beat,.19,0,True)
            if section!=3:
                for b in [1,3]:put(a,rim(),at+b*beat,.036,.12,True)
            for j,b in enumerate([.5,1.5,2.5,3.5]):
                put(a,hat(),at+b*beat,.033*(.8+rng.random()*.2),(-.35 if j%2 else .35),True)
    elif kind=="B05":
        chords=[[62,66,69,73,76],[55,59,62,66,69],[52,55,59,62,66],[57,61,64,69,71]]
        roots=[38,43,40,45]
        phrases=[[74,78,81,83,81,78],[74,79,83,81,79,78],[76,79,83,86,83,79],[76,81,85,86,81,73]]
        for bar in range(bars):
            ci=(bar%8)//2;section=bar//8;at=bar*barsec
            if bar%2==0:
                padchord(a,chords[ci],at,2*barsec+1.3,.037)
                melodic=phrases[ci] if section!=3 else [n-12 for n in phrases[ci]]
                melody(a,melodic,[0,1,2.5,4,5.5,6.5],at,beat,.13 if section!=2 else .09,"mallet")
            for b,n,g in [(0,roots[ci],.22),(1.5,roots[ci]+12,.10),(2,roots[ci]+7,.11),(3.5,roots[ci]+12,.08)]:
                put(a,tone(n,.7,"bass"),at+b*beat,g,0,True)
            for b in [.5,2.5]:
                for k,n in enumerate(chords[ci][1:4]):
                    echo(a,softkeys(n+12,.65),at+b*beat,.037,(k-1)*.3,beat)
            for b in [0,2]:put(a,kick(),at+b*beat,.24,0,True)
            if section!=2:
                for b in [1,3]:put(a,rim(),at+b*beat,.055,.1,True)
            for j,b in enumerate([.5,1.5,2.5,3.5]):
                put(a,hat(),at+b*beat,.044,(-.3 if j%2 else .3),True)
            if bar%8==7:
                echo(a,tone(86,1.4,"bell"),at+3*beat,.055,.2,beat)
    a-=a.mean(axis=0)
    a=np.tanh(a*1.1)/1.1
    a*=.4/np.max(np.abs(a))
    return a,bpm,dur

def measure(path):
    p=command(["ffmpeg","-hide_banner","-i",str(path),"-af","loudnorm=I=-20:TP=-3:LRA=11:print_format=json","-f","null","-"])
    return json.JSONDecoder().raw_decode(p.stderr[p.stderr.rfind("{"):])[0]
def export_pair(name,a,lufs=None):
    raw=WORK/(name+".float.wav");wavfile.write(raw,SR,a.astype(np.float32))
    if lufs is not None:
        m=measure(raw);gain=min(lufs-float(m["input_i"]),-3-float(m["input_tp"]))
        a=a*10**(gain/20);wavfile.write(raw,SR,a.astype(np.float32))
    wav=OUT/(name+".wav")
    command(["ffmpeg","-y","-v","error","-i",str(raw),"-c:a","pcm_s24le",str(wav)])
    command(["ffmpeg","-y","-v","error","-i",str(wav),"-c:a","libmp3lame","-b:a","192k",str(wav.with_suffix(".mp3"))])
    return a

settings=[
("B01","Idle","待機",80,96,-24,"低存在感、無鼓點、漂浮和弦與稀疏電子敲擊"),
("B02","OpeningSafety","開場／安全須知",80,96,-22,"溫暖歡迎、簡單旋律、保留宣導與說話空間"),
("B03","Lobby","大廳／選遊戲／教學",96,80,-20,"沿用前次試聽版：輕快分解和弦與益智節奏"),
("B04","Gameplay","遊戲進行",96,120,-22,"穩定低音脈衝、少量旋律、保持思考專注"),
("B05","FinalResults","大結算／合照",100,96,-19,"明亮向上旋律、較完整節奏、溫暖成就感")]
tracks=[];report=[]
for ident,english,title,bpm,dur,lufs,desc in settings:
    name=f"{ident}_{english}_TechPuzzle_{bpm}bpm_{dur}s_LOOP_v1"
    if ident=="B03":
        for ext in [".wav",".mp3"]:
            shutil.copy2(ROOT/"output/audio/tech-puzzle-v1"/(name+ext),OUT/(name+ext))
        sr,pcm=wavfile.read(OUT/(name+".wav"));a=pcm.astype(np.float64)/2147483648
    else:
        a,actualbpm,actualdur=compose(ident)
        assert actualbpm==bpm and actualdur==dur
        a=export_pair(name,a,lufs)
    tracks.append((ident,name,a))
    seam=float(abs(a[0]-a[-1]).max());assert seam<.01
    master=measure(OUT/(name+".wav"))
    report.append({"id":ident,"seconds":len(a)/SR,"loop_delta":seam,"integrated_lufs":float(master["input_i"]),"true_peak_dbtp":float(master["input_tp"])})
    print(f"Finished {ident}: {len(a)/SR}s / {master['input_i']} LUFS / {master['input_tp']} dBTP",flush=True)
# Additional 53-second cue matching current opening, not a sixth composition.
opening=next(a for ident,name,a in tracks if ident=="B02")
timed=np.zeros((53*SR,2))
timed[2*SR:]=opening[:51*SR]
t=np.arange(53*SR)/SR
# Soft ramps into safety narration level. Opening sequence: 2, 5, 10, 18, 18 seconds.
envelope=np.interp(t,[0,2,3,6.7,7.3,16.7,17.3,51.5,53],[0,0,1,1,.8,.8,.48,.48,0])
timed*=envelope[:,None]
export_pair("B02_OpeningSafety_53s_TIMED_v1",timed)
preview=np.zeros((104*SR,2))
for i,(ident,name,a) in enumerate(tracks):
    clip=a[:20*SR].copy()
    clip[:int(.8*SR)]*=np.linspace(0,1,int(.8*SR))[:,None]
    clip[-int(1.2*SR):]*=np.linspace(1,0,int(1.2*SR))[:,None]
    put(preview,clip,i*21)
raw=WORK/"preview.float.wav";wavfile.write(raw,SR,preview.astype(np.float32))
command(["ffmpeg","-y","-v","error","-i",str(raw),"-c:a","libmp3lame","-b:a","192k",str(OUT/"00_ListenFirst_5BGM_TechPuzzle_v1.mp3")])
readme="""704 腦力競賽｜科技益智感背景音樂全套 v1
2026-12-01
涵蓋表格 B01–B05 五首背景音樂。程式原創作曲與數位合成；無人聲、未使用第三方歌曲、錄音或採樣。
五首是同系列音色、不同情境編曲；B03 保留前次大廳試聽版，其餘四首為本輪新增。
尚未接入遊戲；試聽版，待使用者與現場確認風格、音量和長時間聆聽感受。

先聽 00_ListenFirst_5BGM_TechPuzzle_v1.mp3（1 分 44 秒）
00:00–00:20 B01 待機
00:21–00:41 B02 開場／安全須知
00:42–01:02 B03 大廳／教學
01:03–01:23 B04 遊戲進行
01:24–01:44 B05 大結算／合照

"""
for ident,english,title,bpm,dur,lufs,desc in settings:
    readme+=f"{ident}｜{title}｜{bpm} BPM｜{dur} 秒循環\n{desc}。\n\n"
readme+="""額外附 B02_OpeningSafety_53s_TIMED_v1：同首音樂的 53 秒開場配時版。
0–2 秒安靜，2–7 秒 Logo，7–17 秒介紹，17–35／35–53 秒安全頁；安全須知段主動降低音量，結尾淡出。
這個檔案不是循環檔；日後接入需配合暫停／略過控制。若開場時間改動，請改用 B02 循環版配合程式切換音量。

每首均附 WAV 母檔與 MP3 試聽檔。WAV：48kHz、24-bit、立體聲；MP3：192kbps。
LOOP 檔已將延遲／尾音回接，不加整曲淡入淡出。遊戲精確循環優先用 WAV；進出場由程式處理淡入淡出。
BGM 音量依用途安排，待機較輕、大結算較明亮；不要直接將所有曲目正規化成同一峰值。
總覽為各首前 20 秒剪輯，完整曲目有段落變化，請另外試聽。
沒有另外製作「八款遊戲各一首」：依需求表，八款遊戲先共用 B04。
小結算使用既有音效 S13 配合壓低背景音樂；B05 用於整場大結算。

技術驗證涵蓋全數解碼、48kHz／雙聲道、非靜音、無削波、預期長度、WAV／MP3 對照及五首循環接點。
人耳聽感、混音與實際場域喇叭仍需試聽確認。尚未上傳 Drive，待 Chrome 擴充功能檔案存取設定開啟。
本資料夾包含 13 個音檔（5 首各 WAV／MP3、53 秒配時版各 WAV／MP3、總覽 MP3）、使用說明、CSV 清單及技術檢查 JSON，共 16 檔。
"""
(OUT/"01_README_5BGM_TechPuzzle_v1.txt").write_text(readme,encoding="utf-8-sig")
rows=[]
for p in sorted(OUT.iterdir()):
    if p.suffix not in [".wav",".mp3"]:continue
    probe=json.loads(command(["ffprobe","-v","error","-show_entries","stream=sample_rate,channels,bits_per_raw_sample","-of","json",str(p)]).stdout)["streams"][0]
    b=subprocess.run(["ffmpeg","-v","error","-i",str(p),"-f","f32le","-"],stdout=subprocess.PIPE,check=True).stdout
    x=np.frombuffer(b,np.float32).reshape(-1,2);peak=float(abs(x).max());rms=float(np.sqrt(np.mean(x.astype(np.float64)**2)))
    assert np.isfinite(x).all() and 0<peak<.99 and rms>.001 and probe["sample_rate"]=="48000" and probe["channels"]==2
    expected=104 if p.name.startswith("00_") else 53 if "_53s_" in p.name else next(s[4] for s in settings if p.name.startswith(s[0]))
    assert abs(len(x)/SR-expected)<.001
    if p.suffix==".wav":assert probe["bits_per_raw_sample"]=="24"
    rows.append({"file":p.name,"duration_s":len(x)/SR,"sample_rate":48000,"channels":2,"peak_dbfs":round(20*np.log10(peak),2),"rms_dbfs":round(20*np.log10(rms),2),"sha256":hashlib.sha256(p.read_bytes()).hexdigest()})
with (OUT/"02_AssetManifest_5BGM_TechPuzzle_v1.csv").open("w",encoding="utf-8-sig",newline="") as f:
    w=csv.DictWriter(f,fieldnames=rows[0].keys());w.writeheader();w.writerows(rows)
q={"tracks":report,"audio_count":len(rows),"assets":rows,"upload_status":"pending_browser_file_access","listening_status":"awaiting_user_audition"}
(OUT/"03_AudioQA_5BGM_TechPuzzle_v1.json").write_text(json.dumps(q,ensure_ascii=False,indent=2),encoding="utf-8")
print(json.dumps({"audio_files":len(rows),"all_files":len(list(OUT.iterdir())),"tracks":report},ensure_ascii=False,indent=2))
