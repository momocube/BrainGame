import {settledStandings} from '../public/standings.mjs';
export function archiveFromState(state, zoneNames, rulesSnapshot, previous) {
  const appliedRules = state.rulesSnapshot ?? previous?.rulesSnapshot ?? rulesSnapshot;
  const participantIds = Array.isArray(state.participantIds) ? state.participantIds : [];
  const participants = participantIds.map((zoneId) => {
    const participant = state.participants?.[zoneId] ?? {};
    const totalHalfPoints = Number(participant.totalHalfPoints ?? 0);
    return {
      zoneId,
      name: participant.name ?? zoneNames.get(zoneId) ?? zoneId,
      joinedAt: participant.joinedAt ?? null,
      totalHalfPoints,
      score: totalHalfPoints / 2,
      roundsPlayed: Number(participant.roundsPlayed ?? 0)
    };
  });
  const questionSnapshots = new Map((previous?.roundSnapshots ?? []).map((item) => [item.roundId, item]));
  if (state.phase === 'round_results' && state.currentRound && state.currentRound.id) {
    questionSnapshots.set(state.currentRound.id, {
      roundId: state.currentRound.id,
      questionId: state.currentRound.questionId ?? null,
      questionSeed: state.currentRound.seed ?? null,
      rngAlgorithm: state.currentRound.rngAlgorithm ?? null,
      generatorVersion: state.currentRound.generatorVersion ?? null,
      rulesVersion: state.currentRound.rulesVersion ?? state.rulesVersion ?? null,
      gameId: state.currentRound.gameId,
      round: state.currentRound.round,
      generatedAt: state.currentRound.generatedAt ?? null,
      question: structuredClone(state.currentRound.question)
    });
  }
  return {
    schemaVersion: 1,
    sessionId: state.sessionId,
    rulesVersion: state.rulesVersion ?? appliedRules?.rulesVersion ?? null,
    rulesSnapshot: structuredClone(appliedRules ?? {}),
    startedAt: state.sessionStartedAt ?? null,
    updatedAt: state.updatedAt ?? new Date().toISOString(),
    endedAt: state.phase === 'final_results' ? (state.updatedAt ?? new Date().toISOString()) : null,
    phase: state.phase ?? 'unknown',
    elapsedMs: Number(state.sessionElapsedMs ?? 0),
    sessionExpired: Boolean(state.sessionExpired),
    participants,
    finalRankings: settledStandings(state),
    roundSnapshots: [...questionSnapshots.values()],
    results: structuredClone(Array.isArray(state.results) ? state.results : [])
  };
}

function csvCell(value) {
  if (value == null) return '';
  const text = typeof value === 'string' ? value : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

const CSV_COLUMNS = [
  'session_id', 'started_at', 'ended_at', 'session_phase', 'session_elapsed_ms',
  'player_zone', 'player_name', 'final_rank', 'final_score', 'rounds_played',
  'round_id', 'game_id', 'game_name', 'game_round', 'round_reason', 'round_elapsed_ms',
  'participant_count', 'round_rank', 'round_points', 'completed', 'player_elapsed_ms',
  'mine_hits', 'sequence_progress', 'poker_hand', 'answer',
  'question_id', 'question_seed', 'rng_algorithm', 'generator_version', 'rules_version'
];

function rowFor(session, player, result = null, roundRow = null) {
  return [
    session.sessionId, session.startedAt, session.endedAt, session.phase, session.elapsedMs,
    player?.zoneId ?? roundRow?.zoneId ?? '', player?.name ?? roundRow?.zoneId ?? '',
    session.finalRankings.find((item) => item.zoneId === (player?.zoneId ?? roundRow?.zoneId))?.rank ?? '',
    player?.score ?? '', player?.roundsPlayed ?? '', result?.roundId ?? '', result?.gameId ?? '',
    result?.gameName ?? '', result?.round ?? '', result?.reason ?? '', result?.elapsedMs ?? '',
    result?.participantCount ?? '', roundRow?.rank ?? '', roundRow?.score ?? '',
    roundRow?.completed ?? '', roundRow?.elapsedMs ?? '', roundRow?.mineHits ?? '',
    roundRow?.sequenceProgress ?? '', roundRow?.pokerHand ? JSON.stringify(roundRow.pokerHand) : '',
    result?.answer ? JSON.stringify(result.answer) : '',
    result?.questionId ?? '', result?.questionSeed ?? '', result?.rngAlgorithm ?? '',
    result?.generatorVersion ?? '', result?.rulesVersion ?? session.rulesVersion ?? ''
  ].map(csvCell).join(',');
}

export function sessionToCsv(session) {
  const lines = [CSV_COLUMNS.join(',')];
  const playersById = new Map((session.participants ?? []).map((player) => [player.zoneId, player]));
  const results = [...(session.results ?? [])].reverse();
  if (!results.length) {
    for (const player of session.participants ?? []) lines.push(rowFor(session, player));
  } else {
    for (const result of results) {
      for (const roundRow of result.rows ?? []) {
        lines.push(rowFor(session, playersById.get(roundRow.zoneId), result, roundRow));
      }
    }
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

