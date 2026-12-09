// One horizontal revolution in ten seconds of active round time.
export const autoDegreesPerMs = 360 / 10000;
export function autoYawAt(state, elapsedMs) {
  return ((state?.offset ?? 0) + (state?.since == null ? 0 : Math.max(0, elapsedMs - state.since) * autoDegreesPerMs)) % 360;
}
