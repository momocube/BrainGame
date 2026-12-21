import rules from '../config/game-rules.v1.json';
import release from '../config/field-release.json';
import zoneData from '../config/player-zones.704.json';
import profilePlan from '../config/player-layouts.704.json';
import {GAME_IDS,GameEngine} from '../src/game-engine.mjs';
import {createStageSnapshot} from '../src/stage-view.mjs';
import {icons} from 'game-media';
import {paintCups,syncCupAnimation} from '../public/cup-board.mjs';
import {phaseAt,answerAt} from '../public/cup-layout.mjs';
import {drawBoard} from './boards.mjs';

const catalog={
  minesweeper:['推理','避開地雷，翻開所有安全格。數字代表周圍八格的地雷數，切換插旗模式可標記地雷。','150 秒／關'],
  zero_sum_grid:['計算','數出總和等於目標的所有矩形。可以重疊，也可以只含一格，但不能包含空洞。','60 秒／關'],
  cube_count:['空間','旋轉立體模型，算出所有小方塊的數量。別漏掉藏在後方和底層的方塊。','60 秒／關'],
  solid_puzzle:['空間','轉動模型觀察缺口，從六個零件中找出能剛好補滿外框的那一個。','60 秒／關'],
  memory_poker:['記憶','用 20 秒記住 16 張牌。蓋牌後，選兩張與三張公共牌組成最強牌型。','選牌 30 秒'],
  map_view:['空間','對照眼前的走廊與俯視圖，在地圖點選你的位置，再選擇面向的方向。','30 秒／關'],
  memory_sequence:['記憶','記住每個數字的位置。蓋牌後，從 1 開始依序點出所有數字，挑戰你的記憶力！','從 4 個數字開始'],
  slitherlink:['推理','點兩點之間的邊，連成不分岔的單一封閉圈。每格數字代表四周需要的線段數。','75 至 180 秒'],
  cup_shuffle:['專注','記住紅球的位置，跟著杯子移動。停下來後，選出所有藏球的杯子。','選杯 30 秒']
};
const zones={...zoneData,profilePlan};
const $=sel=>document.querySelector(sel);
const app=$('#app'),modal=$('#modal');
const icon=id=>icons[GAME_IDS.indexOf(id)+1];
const name=id=>rules.games[id].displayName;
let game='memory_sequence',engine,frame,last,renderKey,canvas,paused=false;
let sound=true,ctx,records={};
try{records=JSON.parse(localStorage.getItem('brain-v68')||'{}')||{}}catch{}
function tone(hz=520){
  if(!sound||!window.AudioContext)return;
  try{
    ctx??=new AudioContext();
    if(ctx.state==='suspended')ctx.resume();
    const o=ctx.createOscillator(),g=ctx.createGain();
    o.frequency.value=hz;
    g.gain.setValueAtTime(.06,ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(.0001,ctx.currentTime+.18);
    o.connect(g).connect(ctx.destination);o.start();o.stop(ctx.currentTime+.2);
  }catch{sound=false;updateSound()}
}
function updateSound(){
  const b=$('#sound');
  b.title=sound?'關閉音效':'開啟音效';
  b.setAttribute('aria-pressed',sound);
  b.innerHTML=`<svg viewBox="0 0 24 24"><path d="M3 9h4l5-5v16l-5-5H3Z"/><path d="${sound?'M16 8Q20 12 16 16M19 5Q26 12 19 19':'M16 9l6 6M16 15l6-6'}"/></svg>`;
}
updateSound();
$('#sound').onclick=()=>{sound=!sound;updateSound();tone()};
$('#expand').hidden=!document.fullscreenEnabled;
$('#expand').onclick=async()=>{
  try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}
  catch{$('#expand').hidden=true}
};
$('footer').textContent=`網頁測試版  v${release.version}　·　${release.date}　·　規則 ${rules.rulesVersion}`;
const pathIcon=d=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const play=pathIcon('M6 4L20 12L6 20Z');
const trophy=pathIcon('M7 4H17V11A5 5 0 0 1 7 11ZM7 6H3Q3 13 8 13M17 6H21Q21 13 16 13M12 16V20M8 20H16');
const topScore=id=>Number.isFinite(records[id])?records[id]+' 分':'尚無紀錄';
function home(){
  paused=false;engine=null;canvas=null;cancelAnimationFrame(frame);syncCupAnimation(null,false);
  app.className='home';
  app.innerHTML=`<section class="picker"><div class="heading"><h1>選擇遊戲</h1>
    <button id="random">${pathIcon('M3 6H6C11 6 13 18 18 18H21M18 15L21 18L18 21M3 18H6Q8 18 10 15M14 9Q16 6 18 6H21M18 3L21 6L18 9')}隨機選</button></div>
    <div class="tiles">${GAME_IDS.map(id=>`<button data-game="${id}"><img alt="" src="${icon(id)}"><b>${name(id)}</b></button>`).join('')}</div></section>
    <section class="feature" aria-live="polite"></section>`;
  for(const b of app.querySelectorAll('[data-game]'))b.onclick=()=>choose(b.dataset.game);
  $('#random').onclick=()=>choose(GAME_IDS.filter(g=>g!==game)[Math.floor(Math.random()*8)]);
  choose(game,false);
}
function choose(id,beep=true){
  game=id;
  if(beep)tone();
  for(const b of app.querySelectorAll('[data-game]'))b.setAttribute('aria-pressed',b.dataset.game===id);
  const [tag,desc,time]=catalog[id];
  $('.feature').innerHTML=`<div class="art"><i>✦</i><i>✦</i><i>✦</i><i>✦</i><img src="${icon(id)}" alt=""></div>
    <div class="detail"><div class="category">${tag}挑戰<span>${rules.games[id].rounds} 關</span><span>${time}</span></div>
    <h2>${name(id)}</h2><p>${desc}</p>
    <button class="start" id="start">${play}開始挑戰</button>
    <div class="best">${trophy}個人最佳　${topScore(id)}</div></div>`;
}
function start(){
  tone(780);engine=new GameEngine({rules,zones});
  engine.startSession({initialPlayerCount:1});
  engine.selectGame(game);engine.confirmGameSelection();engine.startAfterTutorial();
  app.className='playing';
  beginRound();
}
function beginRound(){
  canvas=null;renderKey='';paused=false;
  app.innerHTML=`<div class="hud"><button id="pause">Ⅱ　暫停</button><b>${name(game)}</b><span id="score"></span></div>
    <div class="track"><div></div></div><div class="meta"><span id="level"></span><b id="message" role="status"></b><span id="time"></span></div>
    <div id="stage"></div><div id="result"></div>`;
  $('#pause').onclick=pause;
  window.scrollTo(0,0);last=performance.now();refresh();schedule();
}
const round=()=>engine.state.currentRound;
function schedule(){
  cancelAnimationFrame(frame);
  if(engine&&!paused&&engine.state.phase!=='round_results')frame=requestAnimationFrame(loop);
}
function advance(){
  const now=performance.now();
  engine.tick(now-last);last=now;
}
function loop(){
  if(!engine||paused)return;
  advance();refresh();schedule();
}
function act(action){
  if(!engine||paused||engine.state.phase!=='playing')return;
  advance();
  if(engine.state.phase==='playing'){
    engine.act('P1',action);
    tone(round().players.P1.wrongUntilMs>round().elapsedMs?185:520);
  }
  refresh(true);schedule();
}
function pause(){
  if(!engine||paused||engine.state.phase==='round_results')return;
  paused=true;cancelAnimationFrame(frame);syncCupAnimation(null,false);
  $('#stage').replaceChildren();canvas=null;
  modal.innerHTML=`<h2 id="dialogTitle">暫停中</h2><p>${catalog[game][1]}</p><button id="resume" class="start">繼續挑戰</button><button id="leave">結束並回大廳</button>`;
  modal.showModal();
  $('#resume').onclick=resume;
  $('#leave').onclick=()=>{modal.close();home()};
}
function resume(){
  modal.close();paused=false;renderKey='';last=performance.now();refresh();schedule();
}
modal.oncancel=e=>{e.preventDefault();resume()};
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()});
document.addEventListener('keydown',e=>{
  if(!engine||paused||e.repeat)return;
  if(e.key==='Escape')return pause();
  if(!['cube_count','zero_sum_grid'].includes(game)||engine.state.phase!=='playing')return;
  const key=/^\d$/.test(e.key)?e.key:({Backspace:'backspace',Delete:'clear',Enter:'confirm'})[e.key];
  if(key&&!(e.key==='Enter'&&document.activeElement.matches('button'))){e.preventDefault();act({key})}
});
app.addEventListener('click',e=>{
  const id=e.target.closest('button')?.id;
  if(id==='start')start();
  if(id==='home')home();
  if(id==='next'){
    engine.tick(engine.state.resultRemainingMs);
    if(engine.state.phase==='countdown')beginRound();else home();
  }
});
function refresh(force=false){
  const r=round(),p=r.players.P1,t=r.elapsedMs,cfg=rules.games[game];
  const phase=engine.state.phase,done=phase==='round_results';
  const score=engine.state.participants.P1.totalPoints;
  $('#score').textContent=score+' 分';
  $('#level').textContent=`第 ${r.round} / ${cfg.rounds} 關`;
  if(phase==='countdown'){
    const n=Math.ceil(r.countdownMs/1000);
    if(renderKey!==n){
      renderKey=n;$('#message').textContent='準備開始';
      $('#stage').innerHTML=`<div class="count"><strong>${n}</strong><p>${catalog[game][1]}</p></div>`;
    }
    return;
  }
  let stage=phase,from=0,end=r.limitMs;
  let hint=({minesweeper:`地雷 ${r.question.mineCount}　旗子 ${p.flags?.length}`,
    zero_sum_grid:`總和為 ${r.question.targetSum} 的矩形有幾個？`,cube_count:'共有幾個小方塊？',solid_puzzle:'哪個零件能補滿缺口？',
    map_view:'選位置和面向',slitherlink:'連成一個封閉圈'})[game];
  if(game==='memory_sequence'||game==='memory_poker'){
    const memory=(r.question.memorySeconds??cfg.memorySeconds)*1000;
    if(t<memory){
      end=memory;stage='memory';hint=game==='memory_poker'?'記住牌面和位置':'記住數字和位置';
    }else{
      from=memory;
      hint=game==='memory_poker'?(p.locked?'已鎖定，等待比牌':'選兩張牌配公共牌'):
        (p.hearts?`${'♥'.repeat(p.hearts)}　請點 ${p.progress+1}`:'愛心已用完');
    }
  }
  if(game==='cup_shuffle'){
    stage=phaseAt(r.question,t);hint=({show:'記住紅球',cover:'準備換位',shuffle:'跟緊杯子',answer:`找出 ${r.question.balls} 顆紅球`})[stage];
    if(stage==='answer')from=answerAt(r.question);else end=answerAt(r.question);
  }
  const lock=p.wrongUntilMs>t&&!done;
  const key=[phase,stage,lock].join('/');
  $('#message').className=lock?'error':'';
  $('#message').textContent=done?'本關結算':lock?`${game==='minesweeper'?'踩到地雷':'答錯了'}，${Math.ceil((p.wrongUntilMs-t)/1000)} 秒後再試`:
    (p.lastError?.startsWith('答案需')&&!p.entry? p.lastError:hint);
  $('#time').textContent=done?'':Math.ceil((end-t)/1000)+' 秒';
  $('.track div').style.transform='scaleX('+(done?0:Math.max(0,(end-t)/(end-from)))+')';
  if(force||renderKey!==key){
    renderKey=key;
    const snapshot=createStageSnapshot(engine,rules,zones);
    const stageEl=$('#stage');
    stageEl.inert=lock||done;
    canvas=drawBoard(stageEl,snapshot,act,canvas,r);
    if(done)result(snapshot,score);
  }
  if(game==='cup_shuffle'&&!done)paintCups($('.cup-board'),t);
}
function result(snapshot,score){
  cancelAnimationFrame(frame);syncCupAnimation(null,false);
  const r=round(),row=snapshot.results[0].rows[0],a=snapshot.results[0].answer;
  const final=r.round===rules.games[game].rounds;
  if(final){
    records[game]=Math.max(score,Number(records[game])||0);
    try{localStorage.setItem('brain-v68',JSON.stringify(records))}catch{}
  }
  const note=({cube_count:'共 '+a.total+' 個方塊',zero_sum_grid:'共 '+a.count+' 個矩形',solid_puzzle:'正解 '+a.correctId,
    minesweeper:`安全格 ${r.players.P1.safeProgress??0}，正確插旗 ${row.correctFlags} 面`,
    memory_sequence:`依序點出 ${row.sequenceProgress} / ${a.count} 個`,memory_poker:row.pokerHand?.name||'沒有選牌',
    map_view:'正解 '+a.correct?.cell+' '+({north:'朝北',east:'朝東',south:'朝南',west:'朝西'})[a.correct?.heading],
    cup_shuffle:'紅球標示正解',slitherlink:'金色線段標示正解'})[game];
  tone(row.completed?880:260);
  $('#pause').hidden=true;
  $('#result').innerHTML=`<div><b>${row.completed?'完成！':'時間到'} +${row.score} 分</b>　${note}
    ${final?`<strong>挑戰結束　總分 ${score} 分</strong>`:''}</div>
    <div class="actions"><button id="home">回大廳</button>${final?'<button class="start" id="start">再玩一次</button>':'<button class="start" id="next">下一關 →</button>'}</div>`;
}
home();

