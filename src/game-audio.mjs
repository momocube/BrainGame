import { randomUUID } from '../online/crypto.mjs';
import { actionSound, audioScene, countdownValue } from '../public/audio-policy.mjs';
import { pokerStage } from '../public/poker-timing.mjs';

function observation(state, rules) {
  const round = state.currentRound;
  return { phase: state.phase, session: state.sessionId, round: round?.id,
    players: [...state.participantIds], exit: Boolean(state.exitConfirmation),
    countdown: countdownValue(state, rules),
    poker: state.phase === 'playing' && round?.gameId === 'memory_poker' ? pokerStage(round.elapsedMs, rules.games.memory_poker) : null,
    memory: state.phase === 'playing' && round?.gameId === 'memory_sequence' ? round.elapsedMs < round.question.memorySeconds * 1000 : null,
    locks: Object.entries(round?.players ?? {}).filter(([, p]) => p.locked).map(([id]) => id) };
}

/** Ephemeral bounded journal: initial loads baseline the cursor, never replay history. */
export class GameAudio {
  constructor(state, rules, clock) {
    this.clock = clock;
    this.epoch = randomUUID(); this.cursor = 0; this.events = []; this.pending = [];
    this.previous = observation(state, rules);
  }
  action(game, before, after, action) {
    const id = actionSound(game, before, after, action);
    if (id) this.pending.push(id);
  }
  observe(state, rules) {
    const next = observation(state, rules), prev = this.previous;
    const cues = this.pending.splice(0).map(id => ({ id, delay: 0 }));
    const add = (id, delay = 0) => cues.push({ id, delay });
    const changed = next.phase !== prev.phase || next.round !== prev.round || next.session !== prev.session;
    const resumed = prev.phase === 'resume_countdown' && next.phase !== 'paused' && next.phase !== 'resume_countdown';
    if (next.session === prev.session && next.players.length > prev.players.length) add('S04');
    if (next.exit !== prev.exit) add(next.exit ? 'S11' : 'S03');
    if (changed) {
      if (next.phase === 'paused') add('S11');
      else if (resumed) add('S08');
      else if (next.phase === 'game_preview') add('S01');
      else if (next.phase === 'tutorial') add('S02');
      else if (next.phase === 'countdown') add(prev.phase === 'tutorial' ? 'S02' : 'S11');
      else if (next.phase === 'lobby' && !['idle', 'opening', 'round_results'].includes(prev.phase)) add('S03');
      else if (next.phase === 'playing') {
        add('S08');
        if (next.poker) add('G04', 650);
      } else if (next.phase === 'round_results') {
        // A closing cue and the score sting are sequential, never piled together.
        cues.length = 0;
        const result = state.results.find(item => item.roundId === next.round);
        if (state.currentRound?.gameId === 'memory_poker') { add('G04'); add('S13', 400); }
        else if (result?.reason === 'deadline') { add('S12'); add('S13', 950); }
        else add('S13');
      } else if (next.phase === 'final_results') { cues.length = 0; add('S14', 400); }
    }
    if (!changed && !next.exit && next.phase === 'playing') {
      if (next.poker && next.poker !== prev.poker) add('G04');
      if (next.memory === false && prev.memory === true) add('S11');
    }
    if (next.phase === 'playing' && next.poker && next.locks.some(id => !prev.locks.includes(id)) && !cues.some(c => c.id === 'G05')) add('G05');
    if (next.countdown > 0 && (next.countdown !== prev.countdown || changed) && !next.exit) add('S07', cues.some(c => ['S02', 'S11'].includes(c.id)) ? 300 : 0);
    const now = this.clock(), scene = audioScene(state, rules);
    for (const cue of cues) this.events.push({ ...cue, seq: ++this.cursor, at: now, scope: scene.scope });
    this.events = this.events.filter(e => now - e.at < 2500).slice(-64);
    this.previous = next;
  }
  snapshot(state, rules) {
    return { epoch: this.epoch, cursor: this.cursor, now: this.clock(),
      scene: audioScene(state, rules), events: this.events.map(e => ({ ...e })) };
  }
}
