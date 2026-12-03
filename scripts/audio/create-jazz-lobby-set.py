"""Original 704 jazz audition: five compositions and 22 purpose-specific cues.

Render original MIDI through GeneralUser GS / FluidSynth; never copy reference music.
Requires numpy, scipy, ffmpeg, ffprobe. Runtime and sound bank live in the work folder.
Run from any directory. Only writes this audition's output and work directories.
"""
from pathlib import Path
import argparse, csv, ctypes as C, hashlib, json, math, os, shutil, struct, subprocess
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'output/audio/jazz-lobby-v1'
WORK = ROOT / 'output/audio/jazz-lobby-v1-work'
SR = 48000
SF = WORK / 'tools/GeneralUser-GS.sf2'
DLLDIR = WORK / 'tools/fluidsynth/fluidsynth-v2.6.3-win10-x64-cpp11/bin'
for p in (OUT, WORK, OUT/'midi'): p.mkdir(parents=True, exist_ok=True)
_dll_directory = os.add_dll_directory(str(DLLDIR))
lib = C.CDLL(str(DLLDIR/'libfluidsynth-3.dll'))

def api(name, result, *args):
    fn = getattr(lib, name); fn.restype = result; fn.argtypes = args; return fn
ptr, I, F, D, S = C.c_void_p, C.c_int, C.c_float, C.c_double, C.c_char_p
new_settings = api('new_fluid_settings', ptr)
setnum = api('fluid_settings_setnum', I, ptr, S, D)
setint = api('fluid_settings_setint', I, ptr, S, I)
new_synth = api('new_fluid_synth', ptr, ptr)
load_sf = api('fluid_synth_sfload', I, ptr, S, I)
program = api('fluid_synth_program_select', I, ptr, I, I, I, I)
cc = api('fluid_synth_cc', I, ptr, I, I, I)
noteon = api('fluid_synth_noteon', I, ptr, I, I, I)
noteoff = api('fluid_synth_noteoff', I, ptr, I, I)
write = api('fluid_synth_write_float', I, ptr, I, ptr, I, I, ptr, I, I)
delete_synth = api('delete_fluid_synth', None, ptr)
delete_settings = api('delete_fluid_settings', None, ptr)

# channel: (bank, program, volume, pan). MIDI program numbers are zero-based.
PARTS = {0:(0,0,91,49), 1:(0,4,64,79), 2:(0,32,100,64),
         3:(0,11,68,84), 4:(0,26,62,36), 5:(0,59,65,66), 9:(128,0,81,64)}

def run(args):
    r = subprocess.run(args, capture_output=True, text=True, encoding='utf-8', errors='replace')
    if r.returncode: raise RuntimeError(r.stderr[-6000:])
    return r

class Score:
    def __init__(self, bpm, bars=0, seconds=None, seed=704):
        self.bpm=bpm; self.beat=60/bpm; self.bars=bars
        self.seconds=seconds if seconds is not None else bars*4*self.beat
        self.notes=[]; self.rng=np.random.default_rng(seed)

    def n(self, ch, pitch, at, duration, vel=80, human=False):
        # Beat-relative notation; capped humanization never moves a note before time zero.
        t=at*self.beat
        if human: t+=float(self.rng.uniform(-.006,.006))
        v=int(np.clip(vel+(self.rng.integers(-4,5) if human else 0),1,127))
        self.notes.append((max(0,t),ch,int(pitch),v,max(.018,duration*self.beat)))

    def chord(self, ch, pitches, at, duration, vel=64):
        for k,p in enumerate(pitches): self.n(ch,p,at+k*.009,duration,vel-(k%2)*3,True)

def render(score, loop=False):
    settings=new_settings()
    for key,val in [(b'synth.sample-rate',SR),(b'synth.gain',.7),
                    (b'synth.reverb.room-size',.42),(b'synth.reverb.damp',.65),
                    (b'synth.reverb.width',60),(b'synth.reverb.level',.12)]:
        assert setnum(settings,key,val)==0, key
    for key,val in [(b'synth.chorus.active',0),(b'synth.reverb.active',1),
                    (b'synth.polyphony',256),(b'synth.cpu-cores',1)]:
        assert setint(settings,key,val)==0, key
    synth=new_synth(settings)
    # Windows SoundFont loader accepts UTF-8 paths.
    sfid=load_sf(synth,str(SF).encode('utf-8'),1)
    if sfid<0: raise RuntimeError('Cannot load GeneralUser GS')
    for ch,(bank,prog,vol,pan) in PARTS.items():
        assert program(synth,ch,sfid,bank,prog)==0
        cc(synth,ch,7,vol);cc(synth,ch,10,pan);cc(synth,ch,91,20);cc(synth,ch,93,0)
    length=round(score.seconds*SR); repeats=3 if loop else 1
    events=[]
    for rep in range(repeats):
        for at,ch,pitch,vel,duration in score.notes:
            pos=round(at*SR)+rep*length
            events.extend([(pos,1,ch,pitch,vel),(pos+round(duration*SR),0,ch,pitch,0)])
    events.sort()
    audio=np.zeros((length*repeats,2),np.float32);pos=0
    def fill(end):
        nonlocal pos
        while pos<end:
            n=min(16384,end-pos);block=audio[pos:pos+n]
            assert write(synth,n,block.ctypes.data,0,2,block.ctypes.data,1,2)==0
            pos+=n
    try:
        for at,on,ch,pitch,vel in events:
            if at>=len(audio): break
            fill(at)
            if on: noteon(synth,ch,pitch,vel)
            else: noteoff(synth,ch,pitch)
        fill(len(audio))
    finally:
        delete_synth(synth);delete_settings(settings)
    # Two full repetitions establish sustained notes and reverb before capture.
    return audio[-length:].copy()

def vlq(n):
    a=[n&127];n>>=7
    while n: a.insert(0,(n&127)|128);n>>=7
    return bytes(a)

def midi(score,path):
    ppq=960; tempo=round(60_000_000/score.bpm)
    events=[(0,b'\xff\x51\x03'+tempo.to_bytes(3,'big')),(0,b'\xff\x58\x04\x04\x02\x18\x08')]
    for ch,(bank,prog,vol,pan) in PARTS.items():
        events.extend([(0,bytes([0xC0|ch,prog])),(0,bytes([0xB0|ch,7,vol])),(0,bytes([0xB0|ch,10,pan]))])
    for at,ch,p,v,duration in score.notes:
        events.extend([(round(at/score.beat*ppq),bytes([0x90|ch,p,v])),
                       (round((at+duration)/score.beat*ppq),bytes([0x80|ch,p,0]))])
    events.sort(key=lambda x:(x[0],0 if x[1][0]&0xF0==0x80 else 1))
    track=bytearray();last=0
    for tick,msg in events:track+=vlq(tick-last)+msg;last=tick
    end=max(last,round(score.seconds/score.beat*ppq))
    track+=vlq(end-last)+b'\xff\x2f\x00'
    path.write_bytes(b'MThd'+struct.pack('>IHHH',6,0,1,ppq)+b'MTrk'+struct.pack('>I',len(track))+track)

# Root, third, fifth, seventh, ninth. Pitches voice-lead within the middle register.
H={
 'D':(38,[54,61,64,69], [74,78,81,83,85,86]),
 'Bm':(35,[57,62,66,73],[74,78,81,83,85,86]),
 'Emin':(40,[55,62,66,71],[74,76,78,79,81,83]),
 'A':(33,[55,61,66,71],[73,76,78,79,81,83]),
 'Fmin':(42,[57,64,68,73],[73,76,78,81,83,85]),
 'B7':(35,[57,63,66,72],[72,75,78,81,83,84]),
 'G':(43,[54,59,62,69],[74,78,79,81,83,86]),
 'Gm':(43,[58,62,64,69],[74,76,79,81,82,86]),
 'E7':(40,[56,62,66,73],[74,76,78,80,83,85]),
 'F7':(42,[58,64,67,73],[73,76,78,79,82,85]),
 'C9':(36,[58,64,67,74],[74,76,79,81,82,86]),
 'D7':(38,[54,60,64,71],[72,74,76,78,81,83]),
}

SETTINGS=[
 ('B01','Idle','待機',112,32,-22,'輕巧電鋼琴、兩拍低音與短切分；保留節奏感'),
 ('B02','OpeningSafety','開場／安全須知',116,32,-21,'明亮鋼琴歡迎句、輕鼓；安全須知另附配時降音量版'),
 ('B03','Lobby','大廳／選遊戲／教學',128,48,-18.5,'鋼琴主題、行進低音、切分和弦與 ride；主要風格試聽曲'),
 ('B04','Gameplay','八款遊戲進行',120,64,-21,'穩定爵士 funk 律動、節制旋律；避免干擾記憶與思考'),
 ('B05','FinalResults','大結算／合照',136,48,-18.5,'明亮爵士合奏、鋼琴與短銅管應答；可循環停留'),
]

def compose(ident,bpm,bars):
    s=Score(bpm,bars,seed=704000+int(ident[1:])); swing=.59 if ident!='B04' else .55
    progs={
      'B01':['D','D','Bm','E7','Emin','A','D','A','G','Gm','Fmin','B7','Emin','A','D','A'],
      'B02':['G','G','Fmin','B7','Emin','A','D','D','G','C9','Fmin','B7','Emin','A','D','A'],
      'B03':['D','B7','Emin','A','Fmin','B7','Emin','A','G','Gm','Fmin','B7','Emin','A','D','A'],
      'B04':['Bm','Bm','E7','E7','G','F7','Bm','F7','Emin','A','D','D','G','F7','Bm','F7'],
      'B05':['D','F7','Bm','D7','G','Gm','D','A','G','A','Fmin','B7','Emin','A','D','A'],
    }
    # Each motif is an original rhythmic cell in local chord/scale degrees.
    motifs={
      'B01':[(0,2,.65), (1+swing,1,.35), (3,0,.55)],
      'B02':[(0,0,.6), (1,1,.45), (1+swing,2,.35), (2+swing,4,.65)],
      'B03':[(0,1,.38), (swing,2,.28), (1+swing,4,.4), (2,3,.6), (3+swing,1,.3)],
      'B04':[(swing,1,.4), (2+swing,0,.5)],
      'B05':[(0,0,.38), (swing,1,.3), (1,2,.6), (2+swing,4,.3), (3,3,.6)],
    }
    for bar in range(bars):
        sec=bar//16; local=bar%16; at=bar*4
        key=progs[ident][local]; root,voicing,scale=H[key]
        nextroot=H[progs[ident][(local+1)%16]][0]
        # Range-controlled bass with approaches to the following chord.
        approach=nextroot-1
        while approach-root>7: approach-=12
        while approach-root<-7: approach+=12
        third=3 if key in ['Bm','Emin','Fmin','Gm'] else 4
        if ident in ['B03','B05']:
            bass=[(0,root,.82),(1,root+(third if third<=5 else 3),.78),
                  (2,root+7,.84),(3,approach,.78)]
            if local%4==3: bass.append((3+swing,nextroot+12,.28))
        elif ident=='B04':
            bass=[(0,root,.7),(1+swing,root+12,.28),(2,root+7,.62),(3+swing,approach,.3)]
        else: bass=[(0,root,1.3),(2,root+7,1.15),(3+swing,approach,.3)]
        for b,p,d in bass:s.n(2,p,at+b,d,88 if ident!='B01' else 76,True)
        # Rootless 7th/9th/13th comping with rhythmic variation and short releases.
        comp=[(swing,.52),(2+swing,.62)] if bar%2==0 else [(1,.62),(3+swing,.32)]
        if ident=='B04':comp=[(.5,.45),(2.5,.48)]
        for b,d in comp:s.chord(1,voicing,at+b,d,63 if ident!='B01' else 57)
        if ident in ['B03','B05'] and local%4==2:
            s.chord(4,[voicing[0]+12,voicing[2]+12],at+3,.3,53)
        # 16-bar theme, answering variation, instrumental return / bridge.
        play=(ident not in ['B01','B04'] or local%2==0)
        if play:
            motif=motifs[ident]
            if local%4 in (1,3):
                motif=[(.5,2,.45),(1+swing,1,.35),(2+swing,0,.7)]
            if ident=='B04':motif=motifs[ident]
            if sec%3==1:motif=[(b,(idx+1)%5,d) for b,idx,d in motif if b<3.2]
            if sec%3==2 and local<8:motif=motif[::2]
            lead=1 if ident=='B01' else 3 if sec%3==1 and ident=='B03' else 0
            for b,idx,d in motif:
                pitch=scale[idx]
                if ident=='B04':pitch-=12
                s.n(lead,pitch,at+b,d,82 if ident in ['B03','B05'] else 70,True)
            # Cadential responses, deliberate rests between phrases.
            if local%4==3 and ident not in ['B01','B04']:
                for j,idx in enumerate([3,2,1]):s.n(0,scale[idx],at+3+j*.28,.21,67+j*3,True)
        if ident=='B05' and sec!=1 and local in (1,5,9,13):
            for b,idx in [(1,2),(2+swing,1)]:s.n(5,scale[idx]-12,at+b,.55,65,True)
        if ident=='B01' and local%4==3:s.n(3,scale[2],at+2+swing,.65,57,True)
        # Groove: quiet kick, rim/snare, lively ride/hat articulation, no time-pressure ramps.
        kickvel=52 if ident in ['B01','B02'] else 65
        for b,v in [(0,kickvel),(2,kickvel-7)]:s.n(9,36,at+b,.12,v,True)
        if ident in ['B03','B05'] and local%2==1:s.n(9,36,at+2+swing,.1,43,True)
        for b in [1,3]:
            s.n(9,37 if ident in ['B01','B02','B04'] else 38,at+b,.1,52 if ident!='B05' else 65,True)
            s.n(9,44,at+b,.12,48,True)
        cymbal=51 if ident in ['B03','B05'] else 42
        for b in [0,1,2,3]:
            s.n(9,cymbal,at+b,.15,48 if b%2==0 else 56,True)
        for b in [1+swing,3+swing]:s.n(9,cymbal,at+b,.12,39,True)
        if ident=='B04':
            for b in [.5,2.5]:s.n(9,42,at+b,.1,39,True)
        if local%8==7:
            for j,b in enumerate([2+swing,3,3+swing]):
                s.n(9,[38,48,45][j],at+b,.12,47+j*5,True)
        if ident=='B05' and local==0:s.n(9,49,at,.3,43,True)
    return s

SFX=[
 ('S01','Select','操作／選取',.12,-14,.05,.15,'有效操作一次；密集操作合併，結果音優先'),
 ('S02','Confirm','確認／準備完成',.28,-10,.15,.35,'受理送出、教學準備完成'),
 ('S03','Cancel','取消／返回／修正',.23,-14,.1,.3,'返回或內容確實變更時'),
 ('S04','PlayerJoin','玩家加入',.72,-8,.4,.8,'新增玩家成功，八角色共用'),
 ('S05','SpinTick','隨機選遊戲逐格',.06,-18,.03,.08,'由每次動畫格位切換觸發'),
 ('S06','SpinLand','隨機選遊戲落定',.8,-8,.5,.9,'轉盤2.45秒落定時一次'),
 ('S07','Countdown','倒數單拍',.18,-10,.1,.2,'3、2、1每秒全場一份'),
 ('S08','Start','正式開始',.65,-7,.4,.7,'倒數結束／恢復開始'),
 ('S09','Correct','答對／個人完成',.75,-8,.4,.8,'成功完成；取代操作與確認音'),
 ('S10','Incorrect','答錯／鎖答',.42,-11,.25,.5,'錯答一次，5秒鎖答期間不重播'),
 ('S11','PhaseChange','階段切換／狀態提示',.4,-13,.2,.5,'新題／記憶轉作答／暫停等必要提示'),
 ('S12','RoundEnd','回合結束／時間到',.9,-8,.6,1.,'全場一次，直接小結算可由S13取代'),
 ('S13','RoundResults','小結算／加分',1.85,-6,1.,2.,'小結算一次，不逐人逐分；B04壓低'),
 ('S14','FinalFanfare','大結算揭曉',4.2,-5,3.,5.,'獎盃正式進場觸發，接B05；同分同等待遇'),
 ('G01','MineReveal','踩地雷：安全格揭露',.11,-16,.05,.15,'連鎖揭格合併一次'),
 ('G02','MineFlag','踩地雷：旗標／模式',.16,-14,.1,.2,'插旗／拔旗／模式切換'),
 ('G03','MineHit','踩地雷：踩中地雷',.5,-9,.3,.6,'每顆首次踩中；成績加15秒，非淘汰'),
 ('G04','CardFlip','記憶撲克：翻牌／蓋牌',.32,-13,.2,.5,'每階段全場一次，不逐張牌播放'),
 ('G05','CardLock','記憶撲克：選牌鎖定',.28,-11,.15,.35,'完整選牌確認或自動提交，每人一次'),
 ('G06','Sequence','數字速記：順序正確',.12,-15,.05,.15,'每個正確數字固定音高，最後一格改S09'),
 ('G07','LifeLost','數字速記：扣心／重來',.32,-12,.2,.4,'扣心一次，不鎖答、不重新揭示'),
 ('G08','Eliminated','數字速記：本輪淘汰',.7,-10,.5,.8,'最後一心用完，取代G07'),
]

def cue(ident,seconds):
    s=Score(120,seconds=seconds,seed=704100+sum(map(ord,ident)))
    def n(ch,p,at,d=.12,v=88):s.n(ch,p,at*2,d*2,v)
    def chord(ch,notes,at,d=.25,v=78):
        for j,p in enumerate(notes):n(ch,p,at+j*.003,d,v-j*2)
    if ident=='S01':n(9,76,0,.035,65);n(0,86,0,.025,52)
    elif ident=='S02':
        n(0,78,0,.07);chord(0,[81,86],.075,.1)
    elif ident=='S03':n(4,76,0,.06,70);n(4,69,.075,.07,66)
    elif ident=='S04':
        for j,p in enumerate([74,78,81,83,86]):n(0,p,j*.075,.16,79+j*3)
        chord(1,[62,66,69,73],.3,.26,78);n(9,37,.3,.1,62)
    elif ident=='S05':n(9,77,0,.025,64)
    elif ident=='S06':
        chord(0,[74,78,81,85],0,.3,91);n(3,86,.085,.34,83);n(2,50,0,.25,90)
    elif ident=='S07':n(9,75,0,.05,90);n(3,81,0,.09,68)
    elif ident=='S08':
        for j,p in enumerate([69,73,78]):n(0,p,j*.06,.16,85)
        chord(0,[74,78,81,86],.19,.25,98);n(9,36,.19,.1,78);n(9,42,.19,.1,58)
    elif ident=='S09':
        for j,p in enumerate([78,81,85,86]):n(0,p,j*.09,.22,89)
        chord(1,[62,66,69,73],.27,.24,80);n(3,90,.3,.26,65)
    elif ident=='S10':
        chord(1,[65,69],0,.1,91);chord(1,[62,66],.13,.13,82);n(9,37,0,.06,48)
    elif ident=='S11':
        n(9,70,0,.1,68);n(3,78,.025,.12,83);n(3,81,.105,.14,80)
    elif ident=='S12':
        for j,p in enumerate([81,78,74]):n(0,p,j*.11,.26,83)
        chord(1,[54,61,66],.22,.32,83);n(2,38,.22,.3,81)
    elif ident=='S13':
        for at,p in [(0,74),(.13,78),(.26,81),(.48,85),(.68,86)]:n(0,p,at,.35,90)
        chord(1,[62,66,69,73],.68,.5,88);n(2,38,.68,.5,94)
        n(9,37,.48,.1,62);n(9,51,.68,.2,62)
    elif ident=='S14':
        beat=60/136
        for b,p in [(0,74),(.5,78),(1,81),(1.5,85),(2.5,83),(3,81),(4,86)]:
            n(0,p,b*beat,.24,95);n(5,p-12,b*beat,.22,74)
        for b,notes in [(0,[62,66,69,73]),(2,[64,67,71,74]),(3,[61,67,71,76]),(4,[62,66,69,73,78])]:
            chord(1,notes,b*beat,.36 if b<4 else 1.1,90)
        for b,p in [(0,38),(1,42),(2,40),(3,45),(4,38)]:n(2,p,b*beat,.3 if b<4 else 1.0,98)
        for j in range(8):n(9,38,j*beat/2,.07,48+j*5)
        n(9,49,4*beat,.3,76);n(9,36,4*beat,.2,88)
    elif ident=='G01':n(9,76,0,.025,72);n(3,90,0,.025,50)
    elif ident=='G02':n(9,37,0,.04,75);n(4,74,.035,.04,72)
    elif ident=='G03':n(9,41,0,.13,99);n(9,36,0,.1,75);n(1,50,.06,.17,87)
    elif ident=='G04':n(9,69,0,.08,70);n(9,37,.17,.03,58)
    elif ident=='G05':n(9,37,0,.05,75);chord(4,[78,81],.055,.12,100)
    elif ident=='G06':n(3,86,0,.035,91)
    elif ident=='G07':n(1,66,0,.07,95);n(1,62,.09,.08,85)
    elif ident=='G08':
        for j,p in enumerate([66,62,59]):n(4,p,j*.12,.16,95-j*5)
        n(2,35,.24,.24,75)
    else:raise ValueError(ident)
    return s

def loudness(path):
    r=run(['ffmpeg','-hide_banner','-i',str(path),'-af',
           'loudnorm=I=-20:TP=-2:LRA=11:print_format=json','-f','null','-'])
    return json.JSONDecoder().raw_decode(r.stderr[r.stderr.rfind('{'):])[0]

def export(name,a,lufs=None,peak=None,loop=False):
    a=a.astype(np.float64);a-=a.mean(axis=0)
    if loop:
        # A 3-ms local endpoint correction preserves the bar grid and avoids MP3-style padding.
        n=144;delta=a[0]-a[-1]
        a[-n:]+=np.linspace(0,1,n)[:,None]**2*delta
    else:
        attack=min(48,len(a)//10);release=min(round(.06*SR),len(a)//4)
        a[:attack]*=np.linspace(0,1,attack)[:,None]
        a[-release:]*=np.linspace(1,0,release)[:,None]**1.5
    raw=WORK/(name+'.float.wav')
    wavfile.write(raw,SR,a.astype(np.float32))
    if lufs is not None:
        m=loudness(raw);gain=min(lufs-float(m['input_i']),-2.5-float(m['input_tp']))
        a*=10**(gain/20)
    elif peak is not None:a*=10**(peak/20)/max(np.max(np.abs(a)),1e-10)
    wavfile.write(raw,SR,a.astype(np.float32))
    wav=OUT/(name+'.wav')
    run(['ffmpeg','-y','-v','error','-i',str(raw),'-c:a','pcm_s24le',str(wav)])
    run(['ffmpeg','-y','-v','error','-i',str(wav),'-c:a','libmp3lame','-b:a','192k',str(wav.with_suffix('.mp3'))])
    return a

def load_audio(path):
    sr,a=wavfile.read(path);assert sr==SR
    return a.astype(np.float64)/(2**31 if a.dtype==np.int32 else 1)

def put(buf,a,at,gain=1):
    at=round(at*SR);n=min(len(a),len(buf)-at)
    if n>0:buf[at:at+n]+=a[:n]*gain

def preview_file(name,a):
    # Preview edits may fade; seamless masters never receive global fade-in/fade-out.
    raw=WORK/(name+'.float.wav');wavfile.write(raw,SR,a.astype(np.float32))
    run(['ffmpeg','-y','-v','error','-i',str(raw),'-c:a','libmp3lame','-b:a','192k',str(OUT/(name+'.mp3'))])

def build(selected=None):
    metadata=[]
    for ident,slug,title,bpm,bars,lufs,desc in SETTINGS:
        seconds=bars*240/bpm
        name=f'{ident}_{slug}_JazzLobby_{bpm}bpm_LOOP_v1'
        if not selected or ident in selected:
            score=compose(ident,bpm,bars);midi(score,OUT/'midi'/(name+'.mid'))
            a=render(score,True);export(name,a,lufs=lufs,loop=True)
            print(f'RENDERED {ident} | {bpm} BPM | {seconds:.3f}s',flush=True)
        metadata.append(dict(id=ident,title=title,stem=name,bpm=bpm,bars=bars,seconds=seconds,
                             loop=True,target_lufs=lufs,description=desc))
    for ident,slug,title,seconds,peak,lo,hi,trigger in SFX:
        name=f'{ident}_{slug}_JazzLobby_v1'
        if not selected or ident in selected:
            score=cue(ident,seconds);midi(score,OUT/'midi'/(name+'.mid'))
            a=render(score)
            if ident in ['G03','G04']:
                # Original filtered noise: a restrained thud and paper-like card motion.
                rng=np.random.default_rng(704+len(ident));t=np.arange(len(a))/SR
                noise=sosfilt(butter(2,[180,2200] if ident=='G03' else [1200,6500],
                                     btype='bandpass',fs=SR,output='sos'),rng.standard_normal(len(a)))
                env=np.exp(-t/.065) if ident=='G03' else np.sin(np.pi*np.minimum(t/.24,1))**2
                a+=.07*(noise*env)[:,None]
            export(name,a,peak=peak)
            print(f'RENDERED {ident} | {seconds:.2f}s',flush=True)
        metadata.append(dict(id=ident,title=title,stem=name,seconds=seconds,loop=False,
                             peak_dbfs=peak,min_seconds=lo,max_seconds=hi,trigger=trigger))
    (WORK/'production-metadata.json').write_text(json.dumps(metadata,ensure_ascii=False,indent=2),encoding='utf-8')
    return metadata

def previews(meta):
    music={m['id']:load_audio(OUT/(m['stem']+'.wav')) for m in meta if m['loop']}
    fx={m['id']:load_audio(OUT/(m['stem']+'.wav')) for m in meta if not m['loop']}
    # Start the reel with the lobby, the primary requested style reference.
    reel=np.zeros((104*SR,2));order=['B03','B01','B02','B04','B05'];timeline=[]
    for i,ident in enumerate(order):
        clip=music[ident][:20*SR].copy()
        clip[:round(.04*SR)]*=np.linspace(0,1,round(.04*SR))[:,None]
        clip[-SR:]*=np.linspace(1,0,SR)[:,None]
        put(reel,clip,21*i);timeline.append(dict(at=21*i,id=ident,seconds=20))
    preview_file('00_ListenFirst_5BGM_JazzLobby_v1',reel)
    t=.5;sfxline=[]
    for m in meta:
        if m['loop']:continue
        sfxline.append(dict(at=round(t,3),id=m['id'],seconds=m['seconds']));t+=m['seconds']+.85
    sfxreel=np.zeros((round((t+.2)*SR),2))
    for item in sfxline:put(sfxreel,fx[item['id']],item['at'])
    preview_file('01_ListenFirst_22SFX_JazzLobby_v1',sfxreel)
    # 44-second scene demo: music with UI cues and semantic priority / musical ducking.
    demo=np.zeros((44*SR,2));put(demo,music['B03'][:24*SR],0,.7)
    put(demo,music['B04'][:12*SR],24,.58);put(demo,music['B05'][:8*SR],36,.48)
    scene=[(1,'S04'),(5.45,'S06'),(6.6,'S02'),(10,'S07'),(11,'S07'),(12,'S07'),
           (13,'S08'),(16,'S01'),(17,'S03'),(19,'S09'),(22,'S10'),(25,'G04'),
           (26,'G05'),(28,'G06'),(28.4,'G06'),(29,'G07'),(31,'S13'),(36,'S14')]
    spin=3.;gap=.06
    while spin<5.45:scene.append((spin,'S05'));spin+=gap;gap*=1.09
    for at,ident in scene:
        if ident in ['S09','S13','S14']:
            st=round(at*SR);en=min(len(demo),st+len(fx[ident])+round(.3*SR))
            env=np.ones(en-st);n=min(round(.025*SR),len(env)//3);r=min(round(.25*SR),len(env)//3)
            env[:n]=np.linspace(1,.55,n);env[n:-r]=.55;env[-r:]=np.linspace(.55,1,r)
            demo[st:en]*=env[:,None]
        put(demo,fx[ident],at,.55)
    demo[-SR:]*=np.linspace(1,0,SR)[:,None]
    assert np.max(abs(demo))<.95
    preview_file('02_InContext_JazzLobby_44s_v1',demo)
    # Same B02 arrangement, timed exactly to the current 53-second opening.
    timed=np.zeros((53*SR,2));timed[2*SR:]=music['B02'][:51*SR]
    times=np.arange(len(timed))/SR
    gain=np.interp(times,[0,2,2.15,6.8,7.2,16.8,17.2,51.8,53],[0,0,1,1,.8,.8,.44,.44,0])
    timed*=gain[:,None]
    export('B02_OpeningSafety_JazzLobby_53s_TIMED_v1',timed)
    (WORK/'preview-timelines.json').write_text(json.dumps(dict(bgm=timeline,sfx=sfxline,
        context=[dict(at=round(at,3),id=ident) for at,ident in sorted(scene)]),ensure_ascii=False,indent=2),encoding='utf-8')

def main():
    p=argparse.ArgumentParser();p.add_argument('--only',nargs='*');p.add_argument('--previews-only',action='store_true')
    args=p.parse_args()
    if args.previews_only:meta=json.loads((WORK/'production-metadata.json').read_text(encoding='utf-8'))
    else:meta=build(args.only)
    if not args.only:previews(meta)

if __name__=='__main__':main()
