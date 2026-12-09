import { AUDIO_IDS, AUDIO_DEFAULTS } from './audio-policy.mjs';
import { createTutorialHoldBuffer } from './tutorial-hold-audio.mjs';

export class AudioEventCursor {
  epoch = null; cursor = 0;
  consume(audio, enabled) {
    if (!audio) return [];
    if (audio.epoch !== this.epoch) { this.epoch = audio.epoch; this.cursor = audio.cursor; return []; }
    const events = audio.events.filter(e => e.seq > this.cursor && e.scope === audio.scene.scope &&
      audio.now - e.at < 1200 && AUDIO_IDS.includes(e.id));
    this.cursor = Math.max(this.cursor, audio.cursor);
    return enabled ? events : [];
  }
}

const priority = id => ['S14', 'S13', 'S12', 'G08'].includes(id) ? 3
  : ['S08', 'S09', 'S10', 'G03', 'G07'].includes(id) ? 2 : ['S01', 'S03', 'S05', 'G01', 'G02', 'G06'].includes(id) ? 0 : 1;

/** The only playback implementation; staff/diagnostic pages never instantiate it. */
export function createStageAudio({ contextFactory = () => new AudioContext(), fetcher = fetch,
  clock = () => performance.now(), onStatus = () => {}, eligible = true } = {}) {
  let context, master, musicBus, effectsBus, latest, scene, settings = AUDIO_DEFAULTS;
  let leaseUntil = 0, leaseTimer, music = null, generation = 0, musicGeneration = 0;
  let status = 'standby', duckUntil = 0, rouletteKey = null, rouletteTile = null, rouletteLanded = false;
  let hold = null, holdBuffer = null;
  const buffers = new Map(), failures = new Set(), timers = new Set(), voices = new Set(), lastCue = new Map(), fading = new Set();
  const cursor = new AudioEventCursor();
  const owned = () => eligible && clock() < leaseUntil;
  const enabled = () => owned() && !settings.muted && context?.state === 'running';
  function report(value) { status = value; onStatus(value); }
  function ramp(param, value, seconds = .08) {
    param.cancelScheduledValues(context.currentTime);
    param.setTargetAtTime(value, context.currentTime, Math.max(.005, seconds / 3));
  }
  function cancelCues() {
    stopHold(true);
    generation++;
    for (const timer of timers) clearTimeout(timer);
    timers.clear();
    for (const voice of voices) { try { voice.stop(); } catch {} }
    voices.clear(); duckUntil = 0;
  }
  function stopHold(immediate = false) {
    if (!hold) return;
    const previous = hold; hold = null;
    if (!immediate) ramp(previous.gain.gain, 0, .03);
    try { previous.source.stop(context.currentTime + (immediate ? 0 : .04)); } catch {}
  }
  function syncHold() {
    const progress = latest?.tutorialHold;
    if (!enabled() || scene?.phase !== 'tutorial' || scene.frozen || scene.silent ||
        !settings.effects || !progress?.active) { stopHold(); return; }
    const duration = Math.max(.1, Math.min(10, (progress.requiredMs ?? 1000) / 1000));
    const offset = Math.max(0, (progress.heldMs ?? 0) / 1000);
    if (offset >= duration) { stopHold(); return; }
    if (hold) return;
    if (!holdBuffer || holdBuffer.duration !== duration) {
      holdBuffer = { duration, buffer: createTutorialHoldBuffer(context, duration) };
    }
    const source = context.createBufferSource(), gain = context.createGain();
    source.buffer = holdBuffer.buffer; source.connect(gain); gain.connect(effectsBus);
    gain.gain.value = 0; ramp(gain.gain, 1, .02);
    source.onended = () => { source.disconnect(); gain.disconnect(); };
    hold = { source, gain };
    source.start(0, offset);
  }
  function pauseMusic() {
    musicGeneration++;
    for (const previous of fading) {
      try { previous.source.stop(); } catch {}
      previous.source.disconnect(); previous.gain.disconnect();
    }
    fading.clear();
    if (!music?.source) return;
    music.offset = (music.offset + context.currentTime - music.started) % music.buffer.duration;
    music.source.stop(); music.source.disconnect(); music.source = null;
  }
  async function load(id) {
    if (!buffers.has(id)) {
      buffers.set(id, (async () => {
        const response = await fetcher(`./audio/${id}.wav`);
        if (!response.ok) throw new Error(`${id}: HTTP ${response.status}`);
        const buffer = await context.decodeAudioData(await response.arrayBuffer());
        failures.delete(id);
        return buffer;
      })().catch(error => { buffers.delete(id); failures.add(id); report('error'); throw error; }));
    }
    return buffers.get(id);
  }
  async function unlock() {
    if (!eligible) return;
    if (!context) {
      context = contextFactory(); master = context.createGain(); musicBus = context.createGain(); effectsBus = context.createGain();
      const limiter = context.createDynamicsCompressor();
      limiter.threshold.value = -6; limiter.knee.value = 6; limiter.ratio.value = 12;
      limiter.attack.value = .003; limiter.release.value = .15;
      musicBus.connect(master); effectsBus.connect(master); master.connect(limiter); limiter.connect(context.destination);
      master.gain.value = .8;
      context.addEventListener?.('statechange', () => { if (context.state !== 'running') report('locked'); });
    }
    // Resume must be called directly within the user gesture when the browser blocks autoplay.
    const resumed = context.resume();
    if (context.state !== 'running') report('locked');
    try {
      await resumed;
      if (context.state !== 'running') { report('locked'); return; }
      report('loading');
      syncMusic();
      syncHold();
      await Promise.allSettled(AUDIO_IDS.filter(id => !id.startsWith('B')).map(load));
      report(failures.size ? 'error' : settings.muted ? 'muted' : owned() ? 'ready' : 'standby');
    } catch { report('locked'); }
  }
  async function syncMusic() {
    if (!context || !scene) return;
    ramp(master.gain, owned() && !settings.muted ? .8 : 0);
    ramp(effectsBus.gain, settings.effects);
    // Scene ducking belongs to each track, so an outgoing quiet safety track
    // cannot suddenly become loud when the lobby restores its normal level.
    ramp(musicBus.gain, settings.music * (clock() < duckUntil ? .22 : 1), .35);
    if (!enabled() || scene.frozen) { pauseMusic(); return; }
    if (scene.preloadTrack) load(scene.preloadTrack).catch(() => {});
    const id = scene.track;
    if (music?.id === id && music.source) {
      if (music.duck !== scene.duck) { music.duck = scene.duck; ramp(music.gain.gain, scene.duck, .35); }
      return;
    }
    const token = ++musicGeneration;
    try {
      const buffer = await load(id);
      if (token !== musicGeneration || !enabled() || scene.frozen || scene.track !== id) return;
      const openingToLobby = music?.id === 'B02' && id === 'B03';
      if (music?.id !== id) {
        if (music?.source) {
          const previous = music;
          fading.add(previous);
          ramp(previous.gain.gain, 0, openingToLobby ? .9 : .35);
          previous.source.stop(context.currentTime + (openingToLobby ? 1.2 : .4));
          previous.source.onended = () => { fading.delete(previous); previous.source.disconnect(); previous.gain.disconnect(); };
        }
        // Retain only this BGM and the upcoming lobby track during the opening.
        for (const key of buffers.keys()) if (key.startsWith('B') && key !== id && key !== scene.preloadTrack) buffers.delete(key);
        music = { id, buffer, offset: scene.openingOffset ?? 0, gain: context.createGain(), source: null };
        music.gain.connect(musicBus);
      }
      music.source = context.createBufferSource(); music.source.buffer = buffer; music.source.loop = true;
      music.source.connect(music.gain); music.gain.gain.value = 0;
      music.started = context.currentTime; music.source.start(0, music.offset % buffer.duration);
      music.duck = scene.duck;
      if (openingToLobby) {
        const start = context.currentTime;
        music.gain.gain.setValueAtTime(0, start);
        music.gain.gain.setValueAtTime(0, start + .35);
        music.gain.gain.linearRampToValueAtTime(scene.duck, start + 1.6);
      } else ramp(music.gain.gain, scene.duck, .6);
    } catch { /* Surface the asset failure while gameplay remains usable. */ }
  }
  async function play(id, scope = scene?.scope) {
    if (!enabled() || !scene || scene.silent && id !== 'S11' || !settings.effects) return;
    const time = clock();
    if (time - (lastCue.get(id) ?? -Infinity) < 100) return;
    if (priority(id) === 0 && time - (lastCue.get('operation') ?? -Infinity) < 80) return;
    lastCue.set(id, time); if (priority(id) === 0) lastCue.set('operation', time);
    const token = generation;
    try {
      const buffer = await load(id);
      if (token !== generation || scope !== scene?.scope || !enabled() || clock() - time > 300) return;
      if (voices.size >= 6) { if (priority(id) < 2) return; const first = voices.values().next().value; first.stop(); voices.delete(first); }
      const source = context.createBufferSource(); source.buffer = buffer; source.connect(effectsBus);
      source.onended = () => { voices.delete(source); source.disconnect(); };
      voices.add(source); source.start();
      if (priority(id) >= 3) {
        duckUntil = clock() + buffer.duration * 1000; syncMusic();
        const timer = setTimeout(() => { timers.delete(timer); syncMusic(); }, buffer.duration * 1000);
        timers.add(timer);
      }
    } catch { /* Reported by load(). */ }
  }
  function update(data) {
    latest = data;
    const next = data.audio?.scene;
    if (!next) return;
    if (next.scope !== scene?.scope || next.silent !== scene?.silent || next.frozen !== scene?.frozen) cancelCues();
    scene = next;
    const oldMuted = settings.muted;
    settings = data.audioSettings ?? AUDIO_DEFAULTS;
    if (settings.muted && !oldMuted) cancelCues();
    const cues = cursor.consume(data.audio, enabled());
    const immediate = cues.filter(e => !e.delay);
    const maxPriority = Math.max(-1, ...immediate.map(e => priority(e.id)));
    for (const cue of cues) {
      if (!cue.delay && priority(cue.id) < maxPriority) continue;
      const delay = Math.max(0, cue.delay - (data.audio.now - cue.at));
      if (delay) {
        const token = generation;
        const timer = setTimeout(() => { timers.delete(timer); if (token === generation) play(cue.id, cue.scope); }, delay);
        timers.add(timer);
      } else play(cue.id, cue.scope);
    }
    syncMusic();
    syncHold();
    if (context?.state === 'running') report(failures.size ? 'error' : settings.muted ? 'muted' : owned() ? 'ready' : 'standby');
  }
  function setLease(result, requestedAt) {
    clearTimeout(leaseTimer);
    const wasOwned = owned();
    leaseUntil = result.audioOwner && eligible ? requestedAt + result.leaseMs : 0;
    if (!owned()) { cancelCues(); pauseMusic(); syncMusic(); return; }
    leaseTimer = setTimeout(() => { leaseUntil = 0; cancelCues(); pauseMusic(); syncMusic(); report('standby'); }, Math.max(0, leaseUntil - clock()));
    if (!context) unlock();
    else if (!wasOwned) { if (latest) cursor.consume(latest.audio, false); syncMusic(); syncHold(); }
  }
  function roulette(key, tile, elapsed) {
    if (rouletteKey !== key) { rouletteKey = key; rouletteTile = tile; rouletteLanded = elapsed >= 2450; return; }
    if (elapsed >= 2450 && !rouletteLanded) { rouletteLanded = true; play('S06'); }
    else if (elapsed < 2450 && tile !== rouletteTile) play('S05');
    rouletteTile = tile;
  }
  return { update, setLease, unlock, roulette, status: () => status, eligible,
    silence() { setLease({ audioOwner: false }, 0); },
    dispose() { clearTimeout(leaseTimer); leaseUntil = 0; cancelCues(); pauseMusic(); context?.close(); } };
}
