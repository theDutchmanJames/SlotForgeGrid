// The pace of the recovery checkpoints of a running race (race.ts checkpoint()). Pure: race.ts and the tests use it.
// A checkpoint is the whole race, so it grows with the race: after 8 hours with 16 cars 5.8 MB, about half a second to build, send and write,
// with spikes of 5 to 13 seconds when saves queued up behind each other (long-run check, 2026-12). Every 2 seconds that was a quarter of the time.
// - The time between two grows with what the last one cost: at most 1/SHARE of the time goes to them, never less than MIN apart (a short race keeps
//   its 2 seconds), never more than MAX (a crash loses at most that much of the race; what is restored is exactly the last checkpoint).
// - A checkpoint never waits behind the one before: while one is being written the next is not made, but the one after it, once that one is done.
//   A forced checkpoint (a pause, the review, a heat that is done) is always made.
const RaceCheckpoint = (() => {
  const MIN = 2000,
    MAX = 30000,
    SHARE = 25,
    SAME = 5000; // (when nothing changed, a checkpoint is made only to keep the clock: every 5 seconds, or the gap when that is longer)
  // the time (ms) between two checkpoints, given what the last one cost (ms, real time: from building it to being written)
  const gap = (costMs: unknown) => Math.min(MAX, Math.max(MIN, SHARE * (Number.isFinite(costMs) ? (costMs as number) : 0)));
  const sameGap = (costMs: unknown) => Math.max(SAME, gap(costMs));
  // whether a checkpoint is due: last (when the last one was made, race clock / speed), sig and lastSig (what it is made of, in short), busy (one is being written)
  // soon (review QA3): supplies were spent (a push charge, a repair credit): kept MIN after the last one, whatever the last one cost, but not
  // at once (a push every second made a whole checkpoint every second)
  function due(o: {
    force?: boolean;
    soon?: boolean;
    now: number;
    last?: number;
    sig: string;
    lastSig?: string;
    costMs?: number;
    busy?: boolean;
    speed?: number;
  }) {
    if (o.force || o.last === undefined) return true;
    const k = o.speed || 1,
      since = o.now - o.last;
    if (o.busy && since < (2 * MAX) / k) return false; // (a write that never answers does not stop the checkpoints for good)
    if (o.soon && !o.busy && since >= MIN / k) return true;
    return since >= gap(o.costMs) / k && (o.sig !== o.lastSig || since >= sameGap(o.costMs) / k);
  }
  return { gap, sameGap, due, MIN, MAX, SHARE };
})();
if (typeof module !== 'undefined') module.exports = RaceCheckpoint;
