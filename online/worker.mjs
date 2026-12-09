import {GameEngine,preflightGameQuestions} from '../src/game-engine.mjs';
import {createStageSnapshot} from '../src/stage-view.mjs';
import {handleMouseInput} from '../src/mouse-input.mjs';
import {createIdleInput} from '../src/idle-input.mjs';
import {createAudioLease} from '../src/audio-output.mjs';
import {AUDIO_DEFAULTS,audioSettings as validateAudio} from '../public/audio-policy.mjs';
import {applyEditableRuleSettings,applySavedRuleSettings,getEditableRuleSettings,validateGameRules} from '../src/game-rules.mjs';
import {archiveFromState,sessionToCsv} from '../src/archive.mjs';
import {performControl} from './controls.mjs';
import {readFileSync} from './banks.mjs';

const config=name=>JSON.parse(readFileSync(new URL('../config/'+name+'.json',import.meta.url)));
const defaults=validateGameRules(config('game-rules.v1')), zones={...config('player-zones.704'),profilePlan:config('player-layouts.704')};
const names=new Map(zones.players.map(z=>[z.id,z.name])), streams=new Set(),archives=new Map(),lease=createAudioLease();
let audio={...AUDIO_DEFAULTS}, rules=defaults,engine,idle,db,scheduled,notReadySince;
function save(key,value){if(db) db.transaction('records','readwrite').objectStore('records').put(value,key);}
async function initialize(){
  await new Promise(resolve=>{
    const open=indexedDB.open('704-brain-game-web-v56',1);
    open.onupgradeneeded=()=>open.result.createObjectStore('records');
    open.onerror=()=>resolve();
    open.onsuccess=()=>{db=open.result;const tx=db.transaction('records'),cursor=tx.objectStore('records').openCursor();
      cursor.onsuccess=()=>{const c=cursor.result;if(!c)return;
        if(c.key==='audio')audio=validateAudio(c.value);
        else if(c.key==='rules')rules=applySavedRuleSettings(defaults,c.value);
        else if(c.key.startsWith('session:'))archives.set(c.value.sessionId,c.value);
        c.continue();}; tx.oncomplete=tx.onabort=resolve;};
  });
  engine=new GameEngine({rules,zones,touchProfile:config('venue-704'),onChange:schedule,onSave:state=>{
    if(!state.sessionId)return;
    const record=archiveFromState(state,names,rules,archives.get(state.sessionId));
    archives.set(record.sessionId,record);save('session:'+record.sessionId,record);
  }});
  idle=createIdleInput(engine,point=>{for(const s of streams)if(s.view==='stage')emit(s,'idle-touch',point);});
  setInterval(()=>{
    engine.tick();
    if(['idle','paused','final_results'].includes(engine.state.phase)||readyStages().length)notReadySince=null;
    else if(Date.now()-(notReadySince??=Date.now())>=4000)engine.pause('遊戲分頁已中斷，請重新開啟遊戲畫面。','stage-output');
  },100);
}
const init=initialize();
const stages=()=>[...streams].filter(s=>s.view==='stage');
const readyStages=()=>stages().filter(s=>s.painted&&(s.hidden||Date.now()-s.painted<=4000));
function snapshot(view){
  if(view==='stage')return {...createStageSnapshot(engine,engine.rules,zones),webTabs:true,audioSettings:audio};
  return {...engine.snapshot(),webTabs:true,audioSettings:audio,finalRankings:engine.finalRankings(),output:{stageConnections:stages().length,stageReadyConnections:readyStages().length,stageReady:readyStages().length>0,audioStatus:stages().find(s=>s.clientId===lease.owner(Date.now()))?.audioStatus??'standby'}};
}
function emit(s,type,value){s.port.postMessage({kind:'event',id:s.id,type,value,clientId:s.clientId});}
function schedule(){if(!scheduled)scheduled=setTimeout(()=>{scheduled=null;const cache=new Map();for(const s of streams){if(!cache.has(s.view))cache.set(s.view,snapshot(s.view));emit(s,'message',cache.get(s.view));}},180);}
function remove(s){streams.delete(s);if(s.view==='stage')engine.clearTouchContacts('mouse:'+s.clientId);schedule();}
function editable(){return ['idle','final_results'].includes(engine.state.phase);}
function request(port,m){
  const url=new URL(m.url,'https://game.invalid'), p=url.pathname,b=m.body;
  const s=stages().find(s=>s.port===port && s.clientId===b.clientId);
  if(p==='/api/state')return {value:snapshot(url.searchParams.get('view'))};
  if(p==='/api/stage-ready'){if(!s)return {status:409,value:{error:'請重新連線'}};
    s.painted=Date.now(); s.hidden=b.visibilityState==='hidden';s.audioStatus=b.audioStatus;
    schedule();return {value:lease.claim(s.clientId,Date.now(),b.audioEligible&&!s.hidden)};}
  if(p==='/api/mouse-input'){if(!s)throw Error('遊戲分頁尚未連線');handleMouseInput(engine,b,s.clientId,idle.pointer);return {value:{ok:true}};}
  if(p==='/api/control'){performControl(engine,readyStages,b);return {value:{ok:true,state:snapshot('staff')}};}
  if(p==='/api/audio-settings'){audio=validateAudio(b);save('audio',audio);schedule();return {value:{ok:true,audioSettings:audio}};}
  if(p==='/api/rules'){
    if(m.method==='PUT'){if(!editable())throw Error('場次進行中不可修改設定');rules=applyEditableRuleSettings(defaults,b.settings);engine.applyRules(rules);save('rules',getEditableRuleSettings(rules));schedule();}
    return {value:{ok:true,settings:getEditableRuleSettings(rules),editable:editable()}};}
  if(p==='/api/question-preflight'){if(!editable())throw Error('場次進行中不可檢查題目');const r=applyEditableRuleSettings(defaults,b.settings);const result=preflightGameQuestions(r,{gameIds:Object.keys(r.games).filter(k=>r.games[k].enabled!==false)});return {value:{ok:result.passed,result}};}
  if(p==='/api/sessions')return {value:{sessions:[...archives.values()].sort((a,b)=>b.startedAt.localeCompare(a.startedAt)).map(a=>({sessionId:a.sessionId,startedAt:a.startedAt,phase:a.phase,participantCount:a.participants.length,roundCount:a.results.length}))}};
  const file=p.match(/^\/api\/sessions\/([\w-]+)\.(csv|json)$/);
  if(file&&archives.has(file[1])){const a=archives.get(file[1]);return file[2]==='csv'?{raw:sessionToCsv(a),mime:'text/csv;charset=utf-8'}:{value:a};}
  return {status:404,value:{error:'找不到資料'}};
}
self.onconnect=({ports:[port]})=>{port.onmessage=async({data:m})=>{
  try{await init;
    if(m.kind==='subscribe'){const s={port,id:m.id,clientId:crypto.randomUUID(),view:new URL(m.url,'https://game.invalid').searchParams.get('view')??'staff'};streams.add(s);emit(s,'message',snapshot(s.view));schedule();}
    else if(m.kind==='leave'||m.kind==='unsubscribe'){for(const s of streams)if(s.port===port&&(m.kind==='leave'||m.id===s.id))remove(s);}
    else if(m.kind==='request')port.postMessage({kind:'response',id:m.id,status:200,...request(port,m)});
  }catch(e){port.postMessage({kind:'response',id:m.id,status:400,value:{error:e.message}});console.error(e);}
};};
