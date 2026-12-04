import { pokerTiming, pokerStage } from './poker-timing.mjs';

export const AUDIO_IDS = [
  ...Array.from({ length: 5 }, (_, i) => `B${String(i + 1).padStart(2, '0')}`),
  ...Array.from({ length: 14 }, (_, i) => `S${String(i + 1).padStart(2, '0')}`),
  ...Array.from({ length: 8 }, (_, i) => `G${String(i + 1).padStart(2, '0')}`)
];
export const AUDIO_DEFAULTS = { muted: false, music: .7, effects: .8 };
export function audioSettings(value) {
  if (!value || typeof value.muted !== 'boolean' ||
      !['music', 'effects'].every(key => Number.isFinite(value[key]) && value[key] >= 0 && value[key] <= 1)) {
    throw new Error('音量需介於 0–100%，靜音設定需為開啟或關閉。');
  }
  return { muted: value.muted, music: value.music, effects: value.effects };
}

export function audioScope(state) {
  return `${state.sessionId ?? 'idle'}:${state.currentRound?.id ?? state.selectedGame ?? ''}:${state.phase}`;
}

/** Only public timing and IDs; never transmit answer keys with the audio channel. */
export function audioScene(state, rules) {
  const phase = ['paused', 'resume_countdown'].includes(state.phase) ? state.resumeTarget : state.phase;
  const round = state.currentRound;
  const frozen = ['paused', 'resume_countdown'].includes(state.phase) || Boolean(state.exitConfirmation);
  let track = 'B03', duck = 1;
  if (phase === 'idle') track = 'B01';
  if (phase === 'opening') {
    track = 'B02';
    duck = state.openingElapsedMs < 2000 ? 0 : state.openingElapsedMs >= 17000 ? .48 : .8;
  }
  if (['countdown', 'playing', 'round_results'].includes(phase)) track = 'B04';
  if (phase === 'countdown' || phase === 'round_results') duck = .32;
  if (phase === 'game_preview' && state.randomSelection?.spinning) duck = .4;
  if (phase === 'playing' && round?.gameId === 'memory_sequence' && round.elapsedMs < round.question.memorySeconds * 1000) duck = .4;
  if (phase === 'playing' && round?.gameId === 'memory_poker' && ['community', 'memory'].includes(pokerStage(round.elapsedMs, rules.games.memory_poker))) duck = .4;
  if (phase === 'final_results') track = 'B05';
  return { track, duck, frozen, silent: state.phase === 'paused' || Boolean(state.exitConfirmation),
    scope: audioScope(state), phase: state.phase,
    preloadTrack: phase === 'opening' ? 'B03' : null,
    openingOffset: phase === 'opening' ? Math.max(0, (state.openingElapsedMs - 2000) / 1000) : null };
}

export function actionSound(game, before, after, action) {
  if (before.doneAtMs == null && after.doneAtMs != null) return 'S09';
  if (before.eliminatedAtMs == null && after.eliminatedAtMs != null) return 'G08';
  if ((after.wrongUntilMs ?? 0) > (before.wrongUntilMs ?? 0)) return 'S10';
  if (game === 'memory_sequence') {
    if (after.hearts < before.hearts) return 'G07';
    if (after.progress > before.progress) return 'G06';
    return null;
  }
  if (game === 'minesweeper') {
    if (after.hits.length > before.hits.length) return 'G03';
    if (after.mode !== before.mode || JSON.stringify(after.flags) !== JSON.stringify(before.flags)) return 'G02';
    if (after.revealed.length > before.revealed.length) return 'G01';
    return null;
  }
  if (game === 'memory_poker' && !before.locked && after.locked) return 'G05';
  const keys = ['entry', 'selection', 'selected', 'edges', 'camera'];
  if (!keys.some(key => JSON.stringify(before[key]) !== JSON.stringify(after[key]))) return null;
  if (['clear', 'backspace', 'undo', 'clear_edges'].includes(action.key ?? action.type)) return 'S03';
  return 'S01';
}

export function countdownValue(state, rules) {
  if (state.exitConfirmation) return null;
  if (state.phase === 'resume_countdown') return Math.ceil(state.countdownMs / 1000);
  if (state.phase === 'countdown') return Math.ceil(state.currentRound.countdownMs / 1000);
  if (state.phase === 'playing' && state.currentRound?.gameId === 'memory_poker') {
    const timing = pokerTiming(rules.games.memory_poker);
    const elapsed = state.currentRound.elapsedMs;
    if (elapsed >= timing.selectionEnd && elapsed < timing.revealEnd) return Math.ceil((timing.revealEnd - elapsed) / 1000);
  }
  return null;
}
