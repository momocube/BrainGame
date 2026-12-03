/** Never reassign a disconnected owner before its client-side lease expires. */
export function createAudioLease(duration = 3000) {
  let owner = null, until = 0;
  return {
    claim(id, now, eligible) {
      if (eligible && (now >= until || owner === id)) { owner = id; until = now + duration; }
      return { audioOwner: eligible && owner === id && now < until, leaseMs: duration };
    },
    owner(now) { return now < until ? owner : null; }
  };
}
