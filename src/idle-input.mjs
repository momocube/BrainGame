import { idleSurfaceAt } from '../public/idle-model.mjs';

/** Ephemeral visual feedback only; never changes players, scores or sessions. */
export function createIdleInput(engine, emit) {
  const contacts = new Set();
  let revision = engine.phaseRevision;
  const flash = (px, face) => {
    const point = engine.touchCadPoint(px);
    if (!point || face === null || idleSurfaceAt(point.x, point.y) !== face) return;
    emit({ ...point, phaseRevision: engine.phaseRevision });
  };
  return {
    frame(frame) {
      if (revision !== engine.phaseRevision) { contacts.clear(); revision = engine.phaseRevision; }
      if (engine.state.phase !== 'idle') { contacts.clear(); return; }
      for (const event of frame.events) {
        const id = String(event.id);
        if (event.phase === 'down' && !contacts.has(id)) {
          contacts.add(id);
          flash(event.px, event.face);
        }
        if (event.phase === 'up') contacts.delete(id);
      }
      const alive = new Set(frame.alive.map(String));
      for (const id of contacts) if (!alive.has(id)) contacts.delete(id);
    },
    pointer(payload) {
      if (engine.state.phase !== 'idle' || payload.phase !== 'down') return;
      const point = engine.touchCadPoint(payload.px);
      if (point) flash(payload.px, idleSurfaceAt(point.x, point.y));
    },
    reset() { contacts.clear(); }
  };
}
