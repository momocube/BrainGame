import { canPlayerExit } from './exit-control.mjs';

// Only the active question, layout, floor standings and shared controls affect all playing walls.
// Session history and snapshots of rules for other games are not part of this scene.
export function playingSceneKey(data) {
  const r = data.currentRound, rules = data.gameRules, cfg = rules.games[r.gameId];
  return JSON.stringify([data.phase, data.sessionId, r.id, r.gameId, r.round, r.limitMs, r.question,
    r.gameId === 'memory_sequence' && r.elapsedMs < (r.question?.memorySeconds ?? 0) * 1000,
    cfg, rules.common.layout, data.availableGames, data.participantIds, data.zones, data.layout,
    data.questionPanels, data.reservedRects, data.sharedExitControl, data.exitConfirmation,
    canPlayerExit(data, rules.common.sessionDurationSeconds * 1000), data.input?.ready,
    data.finalRankings, data.participantIds?.map(id => data.playerViews?.[id]?.score)]);
}

export function wallContentKey(panel, directMaze, animatedModel = false) {
  if (!panel) return '';
  // The clock, lock countdown and numeric readout update in place. Only a direct maze
  // can update its selection marker without rebuilding controls; all other choices are structural.
  const { lockRemainingMs, entry, selection, cups, camera, autoYaw, rotationAngles, rotationTrail, ...content } = panel;
  return JSON.stringify([content, !animatedModel && camera, !directMaze && selection, lockRemainingMs > 0]);
}
