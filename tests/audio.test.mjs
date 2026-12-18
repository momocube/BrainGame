import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { GameEngine } from '../src/game-engine.mjs';
import { createStageSnapshot } from '../src/stage-view.mjs';
import { createAudioLease } from '../src/audio-output.mjs';
import { AUDIO_IDS, audioSettings, actionSound } from '../public/audio-policy.mjs';
import { AudioEventCursor, createStageAudio } from '../public/stage-audio.mjs';
import { stageStructureKey } from '../public/stage-rendering.mjs';

const rules = JSON.parse(fs.readFileSync(new URL('../config/game-rules.v1.json', import.meta.url)));
const zones = { ...JSON.parse(fs.readFileSync(new URL('../config/player-zones.704.json', import.meta.url))),
  profilePlan: JSON.parse(fs.readFileSync(new URL('../config/player-layouts.704.json', import.meta.url))) };
function engine(game, count = 4) {
  const e = new GameEngine({ rules, zones, seedFactory: () => 704 });
  e.startSession({ initialPlayerCount: count });
  if (game) { e.selectGame(game); e.confirmGameSelection(); e.startAfterTutorial(); e.tick(3000); }
  return e;
}
function cues(e, action) { const cursor = e.snapshot().audio.cursor; action(); return e.snapshot().audio.events.filter(x => x.seq > cursor).map(x => x.id); }

test('all 27 bundled WAV assets match the delivered originals, have nonempty PCM and correct headers', () => {
  const manifest = JSON.parse(fs.readFileSync(new URL('../public/audio/provenance.json', import.meta.url), 'utf8').replace(/^\uFEFF/, ''));
  assert.equal(manifest.length, 27);
  for (const id of AUDIO_IDS) {
    const data = fs.readFileSync(new URL(`../public/audio/${id}.wav`, import.meta.url));
    assert.equal(data.toString('ascii', 0, 4), 'RIFF'); assert.equal(data.toString('ascii', 8, 12), 'WAVE');
    assert.equal(data.length, manifest.find(a => a.id === id).bytes);
    assert.equal(createHash('sha256').update(data).digest('hex'), manifest.find(a => a.id === id).sha256);
  }
});
test('BGM scene follows opening, memory, results and frozen resume without exposing answers', () => {
  const e = new GameEngine({ rules, zones });
  assert.equal(e.snapshot().audio.scene.track, 'B01');
  e.startSession({ opening: true }); assert.equal(e.snapshot().audio.scene.track, 'B02'); assert.equal(e.snapshot().audio.scene.duck, 0);
  e.tick(18000); assert.equal(e.snapshot().audio.scene.duck, .48);
  e.pause(); assert.equal(e.snapshot().audio.scene.track, 'B02'); assert.equal(e.snapshot().audio.scene.frozen, true);
  e.resume(); assert.equal(e.snapshot().audio.scene.frozen, true);
  e.tick(3000); assert.equal(e.snapshot().audio.scene.frozen, false);
  e.returnToLobby(); assert.equal(e.snapshot().audio.scene.track, 'B03');
  e.selectGame('memory_sequence'); e.confirmGameSelection(); e.startAfterTutorial(); e.tick(3000);
  assert.equal(e.snapshot().audio.scene.track, 'B04'); assert.equal(e.snapshot().audio.scene.duck, .4);
  const view = createStageSnapshot(e, rules, zones);
  assert.equal(JSON.stringify(view.audio).includes('values'), false);
  assert.deepEqual(cues(e, () => e.tick(e.state.currentRound.question.memorySeconds * 1000)), ['S11']);
  assert.equal(e.snapshot().audio.scene.duck, 1);
  e.endSession(); assert.equal(e.snapshot().audio.scene.track, 'B05');
});
test('numeric and choice games emit only accepted changes and one outcome, including new maze and 3D controls', () => {
  for (const game of ['zero_sum_grid', 'cube_count', 'solid_puzzle', 'map_view']) {
    const e = engine(game), p = e.currentPlayer('P1'), q = e.state.currentRound.question;
    assert.deepEqual(cues(e, () => e.act('P1', { type: 'confirm', key: 'confirm' })), []);
    if (['zero_sum_grid', 'cube_count'].includes(game)) {
      assert.deepEqual(cues(e, () => e.act('P1', { key: '1' })), ['S01']);
      assert.deepEqual(cues(e, () => e.act('P1', { key: 'backspace' })), ['S03']);
      assert.deepEqual(cues(e, () => e.act('P1', { key: 'backspace' })), []);
      const answer = game === 'zero_sum_grid' ? q.answers.length : q.total;
      p.entry = String(answer + 1);
      assert.deepEqual(cues(e, () => e.act('P1', { key: 'confirm' })), ['S10']);
      assert.deepEqual(cues(e, () => e.act('P1', { key: '1' })), []);
      e.tick(5000); p.entry = String(answer);
      assert.deepEqual(cues(e, () => e.act('P1', { key: 'confirm' })), ['S09']);
    } else {
      if (game === 'map_view' && q.layout) {
        assert.deepEqual(cues(e, () => e.act('P1', { type: 'select_position', cell: q.correct.cell })), ['S01']);
        assert.deepEqual(cues(e, () => e.act('P1', { type: 'select_heading', heading: q.correct.heading })), ['S01']);
        assert.deepEqual(cues(e, () => e.act('P1', { type: 'select_heading', heading: q.correct.heading })), []);
      } else {
        assert.deepEqual(cues(e, () => e.act('P1', { type: 'select', id: q.correctId })), ['S01']);
      }
      assert.deepEqual(cues(e, () => e.act('P1', { type: 'confirm' })), ['S09']);
    }
    assert.deepEqual(cues(e, () => e.act('P1', { key: 'confirm', type: 'confirm' })), []);
  }
});
test('mine reveal, flags and penalties are separate cues; repeated hits do not replay', () => {
  const e = engine('minesweeper');
  assert.deepEqual(cues(e, () => e.act('P1', { type: 'reveal', index: 5 })), ['G01']);
  assert.deepEqual(cues(e, () => e.act('P1', { type: 'reveal', index: 5 })), []);
  const q = e.currentPlayer('P1').mineBoard;
  assert.deepEqual(cues(e, () => e.act('P1', { type: 'set_mode', mode: 'flag' })), ['G02']);
  assert.deepEqual(cues(e, () => e.act('P1', { type: 'reveal', index: q.mines[0] })), ['G02']);
  e.act('P1', { type: 'reveal', index: q.mines[0] }); e.act('P1', { type: 'set_mode', mode: 'reveal' });
  assert.deepEqual(cues(e, () => e.act('P1', { type: 'reveal', index: q.mines[0] })), ['G03']);
  assert.deepEqual(cues(e, () => e.act('P1', { type: 'reveal', index: q.mines[0] })), []);
});
test('sequence completion and elimination replace ordinary key and heart-loss sounds', () => {
  const e = engine('memory_sequence'), p = e.currentPlayer('P1');
  const good = p.values.indexOf(1), bad = p.values.indexOf(3);
  assert.deepEqual(cues(e, () => e.act('P1', { index: good })), []);
  e.tick(e.state.currentRound.question.memorySeconds * 1000);
  assert.deepEqual(cues(e, () => e.act('P1', { index: good })), ['G06']);
  assert.deepEqual(cues(e, () => e.act('P1', { index: good })), ['G07']);
  e.tick(p.wrongUntilMs - e.state.currentRound.elapsedMs);
  assert.deepEqual(cues(e, () => e.act('P1', { index: bad })), ['G07']);
  e.tick(p.wrongUntilMs - e.state.currentRound.elapsedMs);
  assert.deepEqual(cues(e, () => e.act('P1', { index: bad })), ['G08']);
  e.tick(p.wrongUntilMs - e.state.currentRound.elapsedMs);
  assert.deepEqual(cues(e, () => e.act('P1', { index: bad })), []);
});
test('poker flips by phase, auto-submits only complete selections and shares one countdown', () => {
  const e = engine('memory_poker');
  assert.deepEqual(cues(e, () => e.tick(20000)), ['G04']);
  for (const index of [0,1]) assert.deepEqual(cues(e, () => e.act('P1', { type: 'toggle_card', index })), ['S01']);
  assert.deepEqual(cues(e, () => e.act('P1', { type: 'confirm' })), ['G05']);
  assert.deepEqual(cues(e, () => e.act('P1', { type: 'confirm' })), []);
  for (const index of [0,1]) e.act('P2', { type: 'toggle_card', index });
  assert.deepEqual(cues(e, () => e.tick(10000)), []);
  assert.deepEqual(cues(e, () => e.tick(10000)), []);
  assert.deepEqual(cues(e, () => e.tick(10000)).sort(), ['G04','S13']);
});
test('slitherlink changes and undo are audible, empty undo is silent, solved line prioritizes success', () => {
  const e = engine('slitherlink');
  assert.deepEqual(cues(e, () => e.act('P1', { type: 'undo' })), []);
  assert.deepEqual(cues(e, () => e.act('P1', { type: 'cycle_edge', index: 0 })), ['S01']);
  assert.deepEqual(cues(e, () => e.act('P1', { type: 'undo' })), ['S03']);
  assert.equal(actionSound('slitherlink', { doneAtMs: null }, { doneAtMs: 0 }, {}), 'S09');
});
test('countdown, pause, resume, deadline and result cues are not repeated by snapshots or ticks', () => {
  const e = engine();
  assert.deepEqual(cues(e, () => e.join('P5')), ['S04']);
  e.selectGame('cube_count'); e.confirmGameSelection();
  assert.deepEqual(cues(e, () => e.startAfterTutorial()), ['S02','S07']);
  assert.deepEqual(cues(e, () => e.tick(100)), []);
  assert.deepEqual(cues(e, () => e.tick(900)), ['S07']);
  assert.deepEqual(cues(e, () => e.pause()), ['S11']);
  assert.deepEqual(cues(e, () => e.tick(10000)), []);
  assert.deepEqual(cues(e, () => e.resume()), ['S07']);
  e.tick(1000);e.tick(1000);
  assert.deepEqual(cues(e, () => e.tick(1000)), ['S08','S07']);
  e.tick(2000);
  const audioCursor = e.snapshot().audio.cursor;
  e.snapshot(); e.changed(); assert.equal(e.snapshot().audio.cursor, audioCursor);
  assert.deepEqual(cues(e, () => e.tick(e.state.currentRound.limitMs)), ['S12','S13']);
  const events = e.snapshot().audio.events.slice(-2); assert.equal(events[1].delay, 950);
  assert.deepEqual(cues(e, () => e.tick(10)), []);
});
test('cursor suppresses initial history, duplicates, stale/wrong-scope events and muted backlogs', () => {
  const c = new AudioEventCursor();
  const audio = { epoch:'a',cursor:1,now:1000,scene:{scope:'round'},events:[{seq:1,at:1000,id:'S09',scope:'round'}] };
  assert.deepEqual(c.consume(audio,true),[]);
  audio.cursor=2; audio.events.push({seq:2,at:1000,id:'S10',scope:'round'});
  assert.equal(c.consume(audio,true).length,1);assert.equal(c.consume(audio,true).length,0);
  audio.cursor=3;audio.events.push({seq:3,at:1000,id:'S09',scope:'round'});c.consume(audio,false);
  assert.equal(c.consume(audio,true).length,0);
  audio.cursor=4;audio.events.push({seq:4,at:1000,id:'S09',scope:'other'});assert.equal(c.consume(audio,true).length,0);
  audio.cursor=5;audio.now=4000;audio.events.push({seq:5,at:1000,id:'S09',scope:'round'});assert.equal(c.consume(audio,true).length,0);
  audio.epoch='b';audio.cursor=1;assert.equal(c.consume(audio,true).length,0);
});
test('one output lease includes disconnect grace and audio settings reject invalid levels', () => {
  const lease=createAudioLease();assert.equal(lease.claim('a',0,true).audioOwner,true);
  assert.equal(lease.claim('b',100,true).audioOwner,false);
  assert.equal(lease.claim('a',200,false).audioOwner,false);
  assert.equal(lease.claim('b',2999,true).audioOwner,false);
  assert.equal(lease.claim('b',3000,true).audioOwner,true);
  assert.equal(lease.claim('a',3001,true).audioOwner,false);
  assert.throws(()=>audioSettings({muted:false,music:2,effects:1}));
  assert.deepEqual(audioSettings({muted:true,music:0,effects:1}),{muted:true,music:0,effects:1});
});

function fakeContext() {
  const starts=[]; const param=()=>({ value:1,events:[],cancelScheduledValues(t){this.events.push(['cancel',t]);},setTargetAtTime(v,t,c){this.value=v;this.events.push(['target',v,t,c]);},setValueAtTime(v,t){this.value=v;this.events.push(['set',v,t]);},linearRampToValueAtTime(v,t){this.value=v;this.events.push(['linear',v,t]);} });
  return { state:'running',currentTime:0,sampleRate:48000,destination:{},starts,
    resume:async()=>{},close(){this.state='closed';},
    createGain:()=>({gain:param(),connect(){},disconnect(){}}),
    createDynamicsCompressor:()=>({threshold:param(),knee:param(),ratio:param(),attack:param(),release:param(),connect(){}}),
    decodeAudioData:async()=>({duration:96}),
    createBuffer(channels,length,sampleRate){const data=new Float32Array(length);return {duration:length/sampleRate,getChannelData:()=>data};},
    createBufferSource(){const s={connect(node){this.output=node;},disconnect(){},start(when,offset){starts.push({s,offset});},stop(when){this.stopped=true;this.stopAt=when;}};return s;}
  };
}
const settle=()=>new Promise(resolve=>setImmediate(resolve));
test('audio clocks, events and volume updates do not rebuild the projection DOM',()=>{
  const before={phase:'lobby',audio:{now:1,events:[]},audioSettings:{music:.7}};
  const after={...before,audio:{now:2,events:[{id:'S04'}]},audioSettings:{music:.3}};
  assert.equal(stageStructureKey(before),stageStructureKey(after));
  assert.notEqual(stageStructureKey(before),stageStructureKey({...after,phase:'playing'}));
});
test('playback keeps BGM position through pause, changes music once, cancels delayed cues and obeys lease/mute', async()=>{
  let now=10;const ctx=fakeContext();const player=createStageAudio({contextFactory:()=>ctx,clock:()=>now,fetcher:async()=>({ok:true,arrayBuffer:async()=>new ArrayBuffer(1)})});
  const data={audio:{epoch:'one',cursor:0,now:10,scene:{track:'B04',duck:1,frozen:false,silent:false,scope:'r:playing',phase:'playing'},events:[]}};
  player.update(data);player.setLease({audioOwner:true,leaseMs:3000},now);await settle();await settle();
  assert.equal(ctx.starts.length,1);
  ctx.currentTime=12; data.audio.scene={...data.audio.scene,scope:'r:paused',frozen:true,silent:true};player.update(data);
  assert.equal(ctx.starts[0].s.stopped,true);
  ctx.currentTime=20;data.audio.scene={...data.audio.scene,scope:'r:playing',frozen:false,silent:false};player.update(data);await settle();
  assert.equal(ctx.starts.length,2);assert.equal(ctx.starts[1].offset,12);
  player.update(data);await settle();assert.equal(ctx.starts.length,2);
  data.audio.cursor=1;data.audio.events=[{seq:1,id:'S14',at:10,scope:'r:playing',delay:20}];player.update(data);
  data.audio.scene={...data.audio.scene,scope:'lobby',track:'B03'};player.update(data);await settle();
  await new Promise(r=>setTimeout(r,30));assert.equal(ctx.starts.length,3,'delayed prior-scope fanfare cancelled');
  data.audioSettings={muted:true,music:.7,effects:.8};player.update(data);assert.equal(ctx.starts.at(-1).s.stopped,true);
  player.silence();player.dispose();
});

test('pausing during crossfade stops both background sources',async()=>{
  const ctx=fakeContext(),player=createStageAudio({contextFactory:()=>ctx,clock:()=>10,fetcher:async()=>({ok:true,arrayBuffer:async()=>new ArrayBuffer(1)})});
  const data={audio:{epoch:'fade',cursor:0,now:10,scene:{track:'B01',duck:1,frozen:false,silent:false,scope:'idle'},events:[]}};
  player.update(data);player.setLease({audioOwner:true,leaseMs:3000},10);await settle();await settle();
  data.audio.scene={...data.audio.scene,track:'B03',scope:'lobby'};player.update(data);await settle();
  assert.equal(ctx.starts.length,2);data.audio.scene={...data.audio.scene,frozen:true,silent:true,scope:'paused'};player.update(data);
  assert.ok(ctx.starts.every(({s})=>s.stopped));player.dispose();
});

test('tutorial hold follows progress, does not stack, and stops on release or lost playback eligibility', async()=>{
  const ctx=fakeContext(), player=createStageAudio({contextFactory:()=>ctx,clock:()=>10,fetcher:async()=>({ok:true,arrayBuffer:async()=>new ArrayBuffer(1)})});
  const data={tutorialHold:{active:false,heldMs:0,requiredMs:1000},audio:{epoch:'hold',cursor:0,now:10,scene:{track:'B03',duck:1,frozen:false,silent:false,scope:'tutorial',phase:'tutorial'},events:[]}};
  try {
    player.update(data);player.setLease({audioOwner:true,leaseMs:3000},10);await settle();await settle();
    const holds=()=>ctx.starts.filter(({s})=>s.buffer.duration===1);
    data.tutorialHold={active:true,heldMs:250,requiredMs:1000};player.update(data);
    assert.equal(holds().length,1);assert.equal(holds()[0].offset,.25);
    const samples=holds()[0].s.buffer.getChannelData(0);
    assert.ok(samples.some(v=>Math.abs(v)>.01));assert.ok(samples.every(v=>Number.isFinite(v)&&Math.abs(v)<1));
    player.update(data);assert.equal(holds().length,1,'repeated snapshots never stack holds');
    data.tutorialHold.active=false;player.update(data);assert.equal(holds()[0].s.stopped,true);
    for(const reason of ['mute','effects','pause','phase','lease']) {
      data.audioSettings={muted:false,music:.7,effects:.8};
      data.audio.scene={...data.audio.scene,phase:'tutorial',frozen:false,silent:false};
      data.tutorialHold={active:true,heldMs:100,requiredMs:1000};player.update(data);
      const current=holds().at(-1).s;
      if(reason==='mute')data.audioSettings.muted=true;
      if(reason==='effects')data.audioSettings.effects=0;
      if(reason==='pause')data.audio.scene.frozen=true;
      if(reason==='phase')data.audio.scene.phase='countdown';
      if(reason==='lease')player.silence();else player.update(data);
      assert.equal(current.stopped,true,reason);
    }
  }finally{player.dispose();}
});

test('opening preloads lobby and transitions without raising the outgoing safety music',async()=>{
  const requested=[],ctx=fakeContext(),player=createStageAudio({contextFactory:()=>ctx,clock:()=>10,fetcher:async url=>{requested.push(url);return {ok:true,arrayBuffer:async()=>new ArrayBuffer(1)};}});
  const data={audio:{epoch:'opening',cursor:0,now:10,scene:{track:'B02',duck:.48,preloadTrack:'B03',frozen:false,silent:false,scope:'opening'},events:[]}};
  try {
    player.update(data);player.setLease({audioOwner:true,leaseMs:3000},10);await settle();await settle();
    const outgoing=ctx.starts[0].s;assert.equal(outgoing.output.gain.value,.48);
    ctx.currentTime=51;data.audio.scene={...data.audio.scene,track:'B03',duck:1,preloadTrack:null,scope:'lobby'};
    player.update(data);await settle();
    assert.equal(requested.filter(x=>x==='/audio/B03.wav').length,1,'uses preloaded lobby buffer');
    assert.equal(ctx.starts.length,2);assert.equal(outgoing.stopAt,52.2);
    assert.ok(!outgoing.output.gain.events.some(e=>e[0]==='target'&&e[1]===1),'quiet outgoing track is never boosted');
    const incoming=ctx.starts[1].s;
    assert.deepEqual(incoming.output.gain.events,[['set',0,51],['set',0,51.35],['linear',1,52.6]]);
    player.update(data);await settle();assert.equal(incoming.output.gain.events.length,3,'snapshots preserve transition');
    data.audio.scene.frozen=true;player.update(data);
    assert.equal(incoming.stopped,true);assert.equal(outgoing.stopAt,undefined,'pause stops fading track immediately');
  }finally{player.dispose();}
});
