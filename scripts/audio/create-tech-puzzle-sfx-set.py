"""704 original techno-puzzle SFX set v1: the 16 cues missing from the 27-item list.
Reuses the pure synthesis helpers of create-tech-puzzle-audio.py so timbre, key (D major)
and echo match the existing B01-B05 / S01 S07 S08 S09 S10 S13 audition assets.
No external recordings/samples. Requires numpy, scipy and ffmpeg on PATH.
"""
from pathlib import Path
import ast, csv, hashlib, json, shutil, subprocess
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt

HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[1]
OUT=ROOT/"output/audio/tech-puzzle-sfx-set-v1"
WORK=ROOT/"output/audio/tech-puzzle-sfx-set-v1-work"
LEGACY=Path.home()/"Documents/ChatGPT/腦力競賽/output/audio/tech-puzzle-v1"
OUT.mkdir(parents=True,exist_ok=True);WORK.mkdir(parents=True,exist_ok=True)
SR=48000
rng=np.random.default_rng(70420261202)
tree=ast.parse((HERE/"create-tech-puzzle-audio.py").read_text(encoding="utf-8"))
helpers={"freq","time","edge","tone","stereo","put","wetput","noise","kick","hat","rim","command","fxbuf","finish_fx"}
exec(compile(ast.Module(body=[n for n in tree.body if isinstance(n,ast.FunctionDef) and n.name in helpers],type_ignores=[]),"<synthesis-functions>","exec"))

def swish(d,lo,hi,rise=True):
    """Band-passed noise with a moving centre, used for card flips and transitions."""
    t=time(d);n=rng.standard_normal(len(t))
    lo_band=sosfilt(butter(2,[lo,lo*2],btype="bandpass",fs=SR,output="sos"),n)
    hi_band=sosfilt(butter(2,[hi/2,hi],btype="bandpass",fs=SR,output="sos"),n)
    k=np.linspace(0,1,len(t)) if rise else np.linspace(1,0,len(t))
    env=np.sin(np.pi*np.linspace(0,1,len(t)))**2
    return edge((lo_band*(1-k)+hi_band*k)*env,.004,.03)
def thump(d=.45,f0=42,drop=60):
    t=time(d);phase=2*np.pi*(f0*t+drop*.04*(1-np.exp(-t/.04)))
    return edge(np.sin(phase)*np.exp(-t/.13),.002,.06)

fx={}
# Shared cues --------------------------------------------------------------
x=fxbuf(.3)
for m,at in [(81,0),(86,.07)]: wetput(x,tone(m,.22,"bell"),at,.7,0,echo=.06)
fx["S02_Confirm"]=finish_fx(x,-9)

x=fxbuf(.24)
for m,at in [(81,0),(76,.07)]: put(x,tone(m,.16,"pluck"),at,.7,0)
fx["S03_Cancel"]=finish_fx(x,-13)

x=fxbuf(.78)
for m,at,pan in [(74,0,-.2),(78,.08,0),(81,.16,.2)]: wetput(x,tone(m,.45,"mallet"),at,.6,pan,echo=.12)
wetput(x,tone(86,.5,"bell"),.26,.45,0,echo=.18)
fx["S04_PlayerJoin"]=finish_fx(x,-8)

x=fxbuf(.06); put(x,tone(93,.055,"pluck"),0,1,0)
fx["S05_SpinTick"]=finish_fx(x,-15)

x=fxbuf(.88)
for m,g in [(81,.55),(86,.6),(90,.3)]: wetput(x,tone(m,.75,"bell"),0,g,0,echo=.2)
put(x,tone(74,.6,"mallet"),0,.35,0)
fx["S06_SpinLand"]=finish_fx(x,-7)

x=fxbuf(.42)
put(x,swish(.3,900,7000),0,.35,0)
for m,at in [(78,.12),(81,.2)]: wetput(x,tone(m,.22,"bell"),at,.45,0,echo=.1)
fx["S11_PhaseChange"]=finish_fx(x,-12)

x=fxbuf(1.0)
for m,at,pan in [(86,0,.15),(81,.12,0),(74,.24,-.15)]: wetput(x,tone(m,.7,"bell"),at,.55,pan,echo=.15)
for m in [62,66,69]: put(x,edge(tone(m,.75,"pad"),.04,.45),.24,.16,0)
fx["S12_RoundEnd"]=finish_fx(x,-8)

# S14: grows from S13's bell motif into a full D-major cadence that hands off to B05 (100 BPM, D major).
x=fxbuf(4.4); beat=.6
put(x,thump(.5,45,40),0,.35,0)
for i,m in enumerate([62,66,69,74,78,81]): wetput(x,tone(m,.6,"mallet"),i*.09,.45,(i/5-.5)*.6,echo=.12)
for m,at in [(79,beat),(81,beat*1.5)]: wetput(x,tone(m,.9,"bell"),.55+at-beat,.5,0,echo=.18)
hit=.55+beat
put(x,kick(),hit,.5,0)
for m in [38,50]: put(x,tone(m,1.6,"bass"),hit,.35,0)
for k,m in enumerate([62,66,69,74,78]): put(x,edge(tone(m,3.0,"pad"),.06,1.8),hit,.13,(k/4-.5)*1.2)
for m in [86,90,93]: wetput(x,tone(m,1.8,"bell"),hit,.35,(m-90)/8,echo=.25)
for i in range(8): put(x,hat(i==7),hit+.15*i,.06*(1-i/10),(-.4 if i%2 else .4))
fx["S14_FinalFanfare"]=finish_fx(x,-4)

# Minesweeper ---------------------------------------------------------------
x=fxbuf(.1)
put(x,tone(86,.08,"pluck"),0,.8,0); put(x,edge(noise(.03,2500,7000)*np.exp(-time(.03)/.006)),0,.25,0)
fx["G01_Mine_Reveal"]=finish_fx(x,-13)

x=fxbuf(.16)
put(x,rim()[:round(.1*SR)],0,.5,0); put(x,tone(74,.12,"pluck"),.025,.6,0)
fx["G02_Mine_Flag"]=finish_fx(x,-12)

x=fxbuf(.58)
put(x,thump(),0,.8,0)
burst=noise(.4,180,2200)*np.exp(-time(.4)/.09)
put(x,edge(burst,.002,.08),0,.45,0)
for m,at in [(57,.02),(50,.12)]: put(x,tone(m,.35,"pluck"),at,.3,0)
fx["G03_Mine_Hit"]=finish_fx(x,-8)

# Memory poker --------------------------------------------------------------
x=fxbuf(.3)
put(x,swish(.18,1500,8000),0,.6,-.2)
put(x,edge(noise(.03,2000,6000)*np.exp(-time(.03)/.005)),.17,.5,.2)
put(x,tone(83,.12,"pluck"),.17,.12,0)
fx["G04_Poker_Flip"]=finish_fx(x,-9)

x=fxbuf(.32)
put(x,rim(),0,.35,0)
for m,at in [(78,0),(86,.08)]: wetput(x,tone(m,.22,"mallet"),at,.6,0,echo=.06)
fx["G05_Poker_Lock"]=finish_fx(x,-10)

# Number memory -------------------------------------------------------------
x=fxbuf(.12); put(x,tone(86,.11,"mallet"),0,1,0)
fx["G06_Number_Step"]=finish_fx(x,-12)

x=fxbuf(.36)
for m,at in [(69,0),(65,.12)]: put(x,tone(m,.24,"pluck"),at,.75,0)
fx["G07_Number_LoseHeart"]=finish_fx(x,-10)

x=fxbuf(.78)
for i,m in enumerate([74,69,66,62]): wetput(x,tone(m,.4,"mallet"),i*.1,.55,0,echo=.1)
put(x,tone(38,.5,"bass"),.3,.4,0)
fx["G08_Number_Eliminated"]=finish_fx(x,-9)

ORDER=["S02_Confirm","S03_Cancel","S04_PlayerJoin","S05_SpinTick","S06_SpinLand","S11_PhaseChange","S12_RoundEnd","S14_FinalFanfare",
       "G01_Mine_Reveal","G02_Mine_Flag","G03_Mine_Hit","G04_Poker_Flip","G05_Poker_Lock","G06_Number_Step","G07_Number_LoseHeart","G08_Number_Eliminated"]
assert set(ORDER)==set(fx)

def save24(stem,a):
    raw=WORK/(stem+".float.wav");wavfile.write(raw,SR,a.astype(np.float32))
    dest=OUT/(stem+".wav")
    command(["ffmpeg","-y","-hide_banner","-loglevel","error","-i",str(raw),"-c:a","pcm_s24le",str(dest)])
    return dest
names={}
for key in ORDER:
    sid,label=key.split("_",1); stem=f"{sid}_{label}_TechPuzzle_v1"
    names[sid]=stem; save24(stem,fx[key])

# Carry the six earlier cues into this folder so all 22 SFX live together, byte-identical.
legacy={}
for p in sorted(LEGACY.glob("S*_TechPuzzle_v1.wav")):
    shutil.copy2(p,OUT/p.name); legacy[p.name[:3]]=p
assert sorted(legacy)==["S01","S07","S08","S09","S10","S13"], sorted(legacy)

def load(p):
    r,a=wavfile.read(p)
    return a.astype(np.float64)/(2**31 if a.dtype==np.int32 else 1)
# Audition reel: in-context sequences first, then every cue isolated in ID order.
preview=fxbuf(60); t=0.
def cue(sid,at,gain=1):
    p=OUT/(names[sid]+".wav") if sid in names else OUT/legacy[sid].name
    put(preview,load(p),at,gain)
timeline=[]
# Lobby: join, random spin decelerating over 2.45s then land, confirm.
cue("S04",0); timeline.append((0,"大廳：玩家加入 S04"))
spin=[];at=1.2;gap=.06
while at<1.2+2.45: spin.append(at);at+=gap;gap*=1.09
for s in spin: cue("S05",s)
cue("S06",1.2+2.45); cue("S02",5.0); timeline.append((1.2,"轉盤逐格 S05 → 落定 S06 → 確認 S02"))
# Gameplay: 3-2-1-start, ops, phase change, round end, small results.
for i in range(3): cue("S07",6.5+i)
cue("S08",9.5); timeline.append((6.5,"倒數 S07 ×3 → 開始 S08"))
cue("S01",11); cue("S03",11.6); cue("S11",12.3); timeline.append((11,"操作 S01／取消 S03／階段切換 S11"))
cue("S12",13.3); cue("S13",14.8); timeline.append((13.3,"回合結束 S12 → 小結算 S13"))
# Minesweeper
for i in range(3): cue("G01",18+i*.3)
cue("G02",19.1); cue("G03",19.8); timeline.append((18,"踩地雷：揭格 G01 ×3／插旗 G02／踩雷 G03"))
# Poker
cue("G04",21.2); cue("S01",22); cue("S01",22.35); cue("S01",22.7); cue("G05",23.2); cue("G04",24)
timeline.append((21.2,"記憶撲克：翻牌 G04／選牌 S01 ×3／鎖定 G05／揭牌 G04"))
# Number memory
for i in range(4): cue("G06",25.2+i*.35)
cue("G07",26.8)
for i in range(2): cue("G06",27.6+i*.35)
cue("G07",28.5); cue("G08",29.4); timeline.append((25.2,"數字速記：順序 G06／扣心 G07／淘汰 G08"))
cue("S06",31); cue("S09",31.9)
timeline.append((31,"答對 S09（對照用）"))
# Final results
cue("S14",33.5); timeline.append((33.5,"大結算揭曉 S14"))
# Isolated new cues in ID order
at=39.
for sid in names:
    if sid in ("S14",):continue
    cue(sid,at); timeline.append((at,f"{sid} 單獨")); at+=max(.9,len(load(OUT/(names[sid]+".wav")))/SR+.5)
preview=preview[:round((at+.5)*SR)]
raw=WORK/"preview.float.wav";wavfile.write(raw,SR,preview.astype(np.float32))
command(["ffmpeg","-y","-hide_banner","-loglevel","error","-i",str(raw),"-c:a","libmp3lame","-b:a","192k",str(OUT/"00_ListenFirst_22SFX_TechPuzzle_v1.mp3")])

# QA + manifest -------------------------------------------------------------
LIMITS={"S01":(.05,.16),"S02":(.15,.35),"S03":(.1,.3),"S04":(.4,.8),"S05":(.03,.08),"S06":(.5,.9),"S07":(.1,.23),"S08":(.4,.85),
        "S09":(.4,.92),"S10":(.25,.5),"S11":(.2,.5),"S12":(.6,1.),"S13":(1.,2.4),"S14":(3.,5.),
        "G01":(.05,.15),"G02":(.1,.2),"G03":(.3,.6),"G04":(.2,.5),"G05":(.15,.35),"G06":(.05,.15),"G07":(.2,.4),"G08":(.5,.8)}
rows=[]
for p in sorted(OUT.glob("*")):
    if p.suffix not in (".wav",".mp3"):continue
    probe=json.loads(command(["ffprobe","-v","error","-show_entries","format=duration:stream=sample_rate,channels,bits_per_raw_sample","-of","json",str(p)]).stdout)
    s=probe["streams"][0]
    dec=subprocess.run(["ffmpeg","-v","error","-i",str(p),"-f","f32le","-"],stdout=subprocess.PIPE,check=True).stdout
    d=np.frombuffer(dec,dtype=np.float32).reshape(-1,2)
    peak=float(abs(d).max());rms=float(np.sqrt(np.mean(d.astype(np.float64)**2)))
    assert np.isfinite(d).all() and 0<peak<.99 and rms>1e-4, p.name
    dur=len(d)/SR; sid=p.name[:3]
    if sid in LIMITS: assert LIMITS[sid][0]-.005<=dur<=LIMITS[sid][1]+.005,(p.name,dur)
    rows.append({"id":sid if sid in LIMITS else "","file":p.name,"source":"v1 試聽版沿用" if sid in legacy else ("本輪新增" if sid in names else "總覽"),
                 "duration_s":round(dur,3),"sample_rate":s["sample_rate"],"channels":s["channels"],
                 "peak_dbfs":round(20*np.log10(peak),2),"rms_dbfs":round(20*np.log10(rms),2),"sha256":hashlib.sha256(p.read_bytes()).hexdigest()})
assert sum(r["id"]!="" for r in rows)==22
with (OUT/"02_AssetManifest_22SFX_TechPuzzle_v1.csv").open("w",encoding="utf-8-sig",newline="") as f:
    w=csv.DictWriter(f,fieldnames=rows[0].keys());w.writeheader();w.writerows(rows)
(OUT/"03_AudioQA_22SFX_TechPuzzle_v1.json").write_text(json.dumps({"sfx_count":22,"new":sorted(names),"carried_over":sorted(legacy),
    "preview_seconds":round(len(preview)/SR,2),"timeline":[[round(a,2),b] for a,b in timeline],"assets":rows,
    "listening_status":"awaiting_user_audition"},ensure_ascii=False,indent=2),encoding="utf-8")
print(json.dumps({"preview_s":round(len(preview)/SR,1),"timeline":timeline},ensure_ascii=False,indent=1))
for r in rows: print(r["id"],r["file"],r["duration_s"],r["peak_dbfs"],r["rms_dbfs"])
