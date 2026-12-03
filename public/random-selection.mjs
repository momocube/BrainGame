export const RANDOM_SELECTION_MS = 2800;
const LANDING_MS = 2450;

/** Two circuits, then decelerate onto the server-selected game and hold it. */
export function rouletteGameId(gameIds, selectedGame, elapsedMs) {
  const target = gameIds.indexOf(selectedGame);
  if (target < 0 || !gameIds.length) return null;
  const progress = Math.max(0, Math.min(1, elapsedMs / LANDING_MS));
  const steps = gameIds.length * 2 + target;
  const step = Math.floor(steps * (1 - (1 - progress) ** 2));
  return gameIds[step % gameIds.length];
}
