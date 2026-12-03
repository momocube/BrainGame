"""Original procedural composition for 704, techno-puzzle audition v1.
No downloaded recordings, sample packs, or third-party melodies.
Requires numpy, scipy and ffmpeg on PATH. Outputs only new audio artifacts.
"""
from pathlib import Path
import csv, hashlib, json, math, subprocess, wave
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/"output"/"audio"/"tech-puzzle-v1"
SCRATCH=OUT.parent/"tech-puzzle-v1-work"
OUT.mkdir(parents=True,exist_ok=True); SCRATCH.mkdir(parents=True,exist_ok=True)
SR=48000; BPM=96; BEAT=60/BPM; BAR=4*BEAT; LENGTH=32*BAR
rng=np.random.default_rng(70420261201)

def freq(m): return 440*2**((m-69)/12)
def time(d): return np.arange(round(d*SR))/SR
def edge(x,attack=.004,release=.02):
    y=x.copy()
    a=min(round(attack*SR),len(y)); r=min(round(release*SR),len(y))
    if a: y[:a]*=np.sin(np.linspace(0,np.pi/2,a))**2
    if r: y[-r:]*=np.cos(np.linspace(0,np.pi/2,r))**2
    return y
def tone(m,d=.7,kind="mallet"):
    t=time(d); f=freq(m); p=2*np.pi*f*t
    if kind=="mallet":
        x=np.sin(p+1.1*np.sin(2*p)*np.exp(-t/.055))*np.exp(-t/.22)
        x+=.12*np.sin(3*p)*np.exp(-t/.065)
    elif kind=="pluck":
        x=(np.sin(p)+.23*np.sin(2*p)+.07*np.sin(3*p))*np.exp(-t/.17)
    elif kind=="bass":
        x=(np.sin(p)+.19*np.sin(2*p)+.07*np.sin(3*p))*np.exp(-t/.3)
    elif kind=="pad":
        x=(np.sin(p)+.22*np.sin(p*1.0018)+.12*np.sin(2*p))*0.7
        return edge(x,1.0,1.2)
    elif kind=="bell":
        x=(np.sin(p)+.25*np.sin(2*p)*np.exp(-t/.14)+.12*np.sin(3*p)*np.exp(-t/.07))*np.exp(-t/.36)
    return edge(x,.004,min(.06,d/4))
def stereo(x,pan=0):
    a=(pan+1)*np.pi/4
    return np.column_stack((x*np.cos(a),x*np.sin(a)))
def put(buf,x,start,gain=1,pan=0,circular=False):
    a=stereo(x,pan) if x.ndim==1 else x
    a=a*gain; pos=round(start*SR)
    if circular:
        pos%=len(buf)
        while len(a):
            n=min(len(a),len(buf)-pos);buf[pos:pos+n]+=a[:n];a=a[n:];pos=0
    else:
        if pos>=len(buf): return
        n=min(len(a),len(buf)-pos)
        buf[pos:pos+n]+=a[:n]
def wetput(buf,x,start,gain,pan=0,echo=.22,circular=False):
    put(buf,x,start,gain,pan,circular)
    for delay,level,p in [(.1875,.18,-pan),(.375,.11,pan),(.071,.08,-.6),(.113,.06,.6)]:
        put(buf,x,start+delay,gain*level*(echo/.22),p,circular)
def noise(d,lo,hi):
    t=time(d); n=rng.standard_normal(len(t))
    return sosfilt(butter(2,[lo,hi],btype="bandpass",fs=SR,output="sos"),n)
def kick():
    t=time(.32); phase=2*np.pi*(48*t+72*.025*(1-np.exp(-t/.025)))
    return edge(np.sin(phase)*np.exp(-t/.075),.002,.025)
def hat(opened=False):
    d=.13 if opened else .065;t=time(d)
    return edge(noise(d,3800,10000)*np.exp(-t/(.032 if opened else .012)),.001,.012)
def rim():
    t=time(.12)
    return edge((np.sin(2*np.pi*880*t)+.4*np.sin(2*np.pi*1430*t))*np.exp(-t/.012)+noise(.12,1800,4500)*.2*np.exp(-t/.018),.001,.02)

# Four 8-bar sections: theme, variation, space, return. D major / B minor colors.
music=np.zeros((round(LENGTH*SR),2),np.float64)
chords=[[62,66,69,73,76],[59,62,66,69,73],[55,59,62,66,69],[57,61,64,66,71]]
roots=[38,35,43,45]
motifs=[[78,81,76,74,78],[78,74,73,69,73],[74,78,81,78,76],[76,73,71,73,69]]
for bar in range(32):
    section=bar//8; ci=(bar%8)//2; chord=chords[ci]; start=bar*BAR
    if bar%2==0:
        for k,m in enumerate(chord):
            put(music,tone(m,6,"pad"),start,.028,[-.65,-.3,0,.35,.65][k],True)
    # restrained bass, two pulses and occasional anticipation
    for b,nn,vel in [(0,roots[ci],.22),(2.5,roots[ci]+12,.11)]:
        put(music,tone(nn,.65,"bass"),start+b*BEAT,vel,0,True)
    if bar%2:
        put(music,tone(roots[ci]+7,.4,"bass"),start+3.5*BEAT,.09,0,True)
    # clockwork arpeggio with generous space
    steps=[0,.75,1.5,2.5,3.25] if section!=2 else [.5,2,3.5]
    for i,b in enumerate(steps):
        nn=chord[(i+bar)%len(chord)]+12
        wetput(music,tone(nn,.7,"pluck"),start+b*BEAT,.071 if section!=2 else .049,(-.38 if i%2 else .38),circular=True)
    # recognizable sparse motif, altered final turn in section four
    if bar%2==0:
        mel=motifs[ci].copy()
        if section==3: mel[-1]+=12 if ci==3 else 0
        if section!=2:
            for k,b in enumerate([.5,1.5,2.25,4,5.5]):
                wetput(music,tone(mel[k],.95,"mallet"),start+b*BEAT,.15 if section!=1 else .13,[-.15,.12,0,.17,-.1][k],circular=True)
        else:
            for k,b in enumerate([1,5]):
                wetput(music,tone(mel[k],1.2,"bell"),start+b*BEAT,.08,(-.2 if k else .2),circular=True)
    if section!=2 or bar%2==0:
        for b in [0,2]: put(music,kick(),start+b*BEAT,.25,0,True)
    if section!=2:
        for b in [1,3]: put(music,rim(),start+b*BEAT,.056,.12,True)
    for i,b in enumerate([.5,1.5,2.5,3.5]):
        put(music,hat(),start+b*BEAT,.043*(.75+rng.random()*.25),(-.35 if i%2 else .35),True)
    if section in [1,3] and bar%4==3:
        put(music,hat(True),start+3.75*BEAT,.03,.45,True)
# Bound the master with a smooth, memoryless saturation; circular tail mixing preserves loop.
music-=music.mean(axis=0)
music=np.tanh(music*1.15)/1.15
music*=.45/max(abs(music).max(),1e-8)

def fxbuf(d): return np.zeros((round(d*SR),2))
def finish_fx(a,peak_db):
    a-=a.mean(axis=0)
    n=min(240,len(a)//5)
    a[:n]*=np.linspace(0,1,n)[:,None]; a[-n:]*=np.linspace(1,0,n)[:,None]
    return a*(10**(peak_db/20)/max(abs(a).max(),1e-8))
fx={}
x=fxbuf(.16);wetput(x,tone(86,.13,"pluck"),0,1,0,echo=.04);fx["S01_Button_TechPuzzle_v1"]=finish_fx(x,-10)
x=fxbuf(.23);put(x,tone(81,.2,"bell"),0,1);fx["S07_CountdownTick_TechPuzzle_v1"]=finish_fx(x,-8)
x=fxbuf(.85)
for m,at in [(74,0),(81,.06),(86,.12)]: wetput(x,tone(m,.65,"bell"),at,.5,0,echo=.15)
fx["S08_Start_TechPuzzle_v1"]=finish_fx(x,-7)
x=fxbuf(.92)
for m,at,pan in [(74,0,-.15),(78,.1,0),(81,.2,.15),(86,.31,0)]:wetput(x,tone(m,.55,"mallet"),at,.7,pan,echo=.13)
fx["S09_Correct_TechPuzzle_v1"]=finish_fx(x,-8)
x=fxbuf(.5)
for m,at in [(66,0),(62,.14)]:put(x,tone(m,.3,"pluck"),at,.75)
fx["S10_Incorrect_TechPuzzle_v1"]=finish_fx(x,-10)
x=fxbuf(2.4)
for m,at in [(74,0),(78,.14),(81,.28),(85,.42),(86,.7)]:
    wetput(x,tone(m,1.25,"bell"),at,.45,(-.15 if m%2 else .15),echo=.23)
for m in [50,62,66,69,73]:
    wetput(x,edge(tone(m,1.55,"pad"),.08,.9),.7,.23,0,echo=.12)
fx["S13_RoundResults_TechPuzzle_v1"]=finish_fx(x,-6)
x=fxbuf(4.1)
for at in [0,1,2]:put(x,fx["S07_CountdownTick_TechPuzzle_v1"],at)
put(x,fx["S08_Start_TechPuzzle_v1"],3)
fx["DEMO_Countdown_321_Start_v1"]=x

def command(args):
    p=subprocess.run(args,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,encoding="utf-8",errors="replace")
    if p.returncode: raise RuntimeError(p.stderr)
    return p
def save24(name,a):
    temp=SCRATCH/(name+".float.wav"); wavfile.write(temp,SR,a.astype(np.float32))
    dest=OUT/(name+".wav")
    command(["ffmpeg","-y","-hide_banner","-loglevel","error","-i",str(temp),"-c:a","pcm_s24le",str(dest)])
    return dest
# Measure once and apply only a constant gain, never time-varying normalization to a loop.
raw=SCRATCH/"bgm.float.wav";wavfile.write(raw,SR,music.astype(np.float32))
r=command(["ffmpeg","-hide_banner","-i",str(raw),"-af","loudnorm=I=-20:TP=-3:LRA=11:print_format=json","-f","null","-"])
measure=json.JSONDecoder().raw_decode(r.stderr[r.stderr.rfind("{"):])[0]
gain=min(-20-float(measure["input_i"]),-3-float(measure["input_tp"]))
music*=10**(gain/20)
bgm=save24("B03_Lobby_TechPuzzle_96bpm_80s_LOOP_v1",music)
command(["ffmpeg","-y","-hide_banner","-loglevel","error","-i",str(bgm),"-c:a","libmp3lame","-b:a","192k",str(bgm.with_suffix(".mp3"))])
for name,a in fx.items():save24(name,a)
# Audition reel: 20 seconds music, then six isolated cues and countdown.
preview=fxbuf(39)
intro=music[:20*SR].copy()
intro[:SR]*=np.linspace(0,1,SR)[:,None];intro[-2*SR:]*=np.linspace(1,0,2*SR)[:,None]
put(preview,intro,0)
for key,at in [("S01_Button_TechPuzzle_v1",21),("S07_CountdownTick_TechPuzzle_v1",23),("S08_Start_TechPuzzle_v1",25),("S09_Correct_TechPuzzle_v1",27),("S10_Incorrect_TechPuzzle_v1",29),("S13_RoundResults_TechPuzzle_v1",31),("DEMO_Countdown_321_Start_v1",34.5)]:
    put(preview,fx[key],at)
temp=SCRATCH/"preview.float.wav";wavfile.write(temp,SR,preview.astype(np.float32))
command(["ffmpeg","-y","-hide_banner","-loglevel","error","-i",str(temp),"-c:a","libmp3lame","-b:a","192k",str(OUT/"00_ListenFirst_TechPuzzle_v1.mp3")])

readme="""704 腦力競賽｜科技益智感試聽版 v1
製作日期：2026-12-01
用途：先確認聲音方向；尚未接入遊戲，亦非全部 27 項音訊需求的完成版。

先播放 00_ListenFirst_TechPuzzle_v1.mp3（39 秒）。
00:00–00:20 大廳音樂
00:21 按鈕
00:23 倒數單拍
00:25 正式開始
00:27 答對
00:29 答錯
00:31 小結算
00:34.5–00:38.6 完整 3、2、1、開始示範

大廳音樂：B03，96 BPM、4/4、D 大調／B 小調色彩，32 小節、80 秒。
音色：柔和合成敲擊、分解和弦、空氣感和弦、圓潤低音與輕量節奏；無人聲。
WAV 是循環母檔，刻意沒有整曲淡入淡出，循環尾音已回接到開頭。
MP3 供試聽；遊戲需要精確循環時優先用 WAV 並由程式處理進出場淡化。
音樂段落：0–20 秒主題、20–40 秒變化、40–60 秒留白、60–80 秒回歸。

音效共 6 種：S01 按鈕、S07 倒數單拍、S08 開始、S09 答對、S10 答錯、S13 小結算。
DEMO_Countdown 為同素材組合的示範檔，不另算新的音效種類。
S07 在程式中依計時逐秒播放；S08 在倒數結束播放，避免用示範檔綁死暫停機制。
WAV 格式：48 kHz、24-bit、立體聲。MP3：192 kbps。
各音效以用途設定峰值，並非每個檔案都一樣響；請先用中低音量試聽。

製作方式：本次自行編寫旋律、和聲、節奏與數位合成，不含下載歌曲、第三方錄音或音色採樣。
不是搜尋到的現成音樂，也不是使用商業音樂生成模型製作。
檔案清單及 SHA-256 見 02_AssetManifest_TechPuzzle_v1.csv。
已做解碼、峰值、非靜音、長度與循環接點檢查；聽感及場域喇叭音量仍需使用者試聽確認。
"""
(OUT/"01_README_TechPuzzle_v1.txt").write_text(readme,encoding="utf-8-sig")
rows=[];qa=[]
for p in sorted(OUT.glob("*")):
    if p.suffix not in [".wav",".mp3"]:continue
    probe=json.loads(command(["ffprobe","-v","error","-show_entries","format=duration:stream=sample_rate,channels,bits_per_raw_sample","-of","json",str(p)]).stdout)
    stream=probe["streams"][0]
    dec=subprocess.run(["ffmpeg","-v","error","-i",str(p),"-f","f32le","-"],stdout=subprocess.PIPE,check=True).stdout
    data=np.frombuffer(dec,dtype=np.float32).reshape(-1,2)
    peak=float(abs(data).max());rms=float(np.sqrt(np.mean(data.astype(np.float64)**2)))
    assert np.isfinite(data).all() and 0<peak<.99 and rms>.001
    item={"file":p.name,"duration_s":round(len(data)/SR,4),"sample_rate":stream["sample_rate"],"channels":stream["channels"],"peak_dbfs":round(20*np.log10(peak),2),"rms_dbfs":round(20*np.log10(rms),2),"sha256":hashlib.sha256(p.read_bytes()).hexdigest()}
    rows.append(item);qa.append(item)
with (OUT/"02_AssetManifest_TechPuzzle_v1.csv").open("w",encoding="utf-8-sig",newline="") as f:
    w=csv.DictWriter(f,fieldnames=rows[0].keys());w.writeheader();w.writerows(rows)
seam=float(np.max(np.abs(music[0]-music[-1])))
adj=np.abs(np.diff(music,axis=0))
assert seam<.01 and len(music)==3840000
report={"output":str(OUT),"audio_files":len(rows),"total_files":len(list(OUT.iterdir())),"bgm_gain_db":gain,"bgm_initial_loudness":measure,"loop_boundary_delta":seam,"normal_step_p999":float(np.quantile(adj,.999)),"assets":qa}
(SCRATCH/"qa-report.json").write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding="utf-8")
print(json.dumps(report,ensure_ascii=False,indent=2))
