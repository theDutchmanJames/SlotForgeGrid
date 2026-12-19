'use strict';
// A virtual clock for the Scalextric Pro (ARC Pro) tests (SF.ArcClock): advance() fires the timers in order and lets the promises settle between them.
type Timer = { id: number; at: number; fn: () => void };
function fakeClock() {
  let t = 0,
    nextId = 1,
    timers: Timer[] = [];
  const flush = async () => {
    for (let i = 0; i < 5; i++) await new Promise<void>(r => setImmediate(r));
  };
  return {
    now: () => t,
    setTimeout(fn: () => void, ms: number): unknown {
      const id = nextId++;
      timers.push({ id, at: t + Math.max(0, ms), fn });
      return id;
    },
    clearTimeout(h: unknown) {
      timers = timers.filter(x => x.id !== h);
    },
    async advance(ms: number) {
      const end = t + ms;
      await flush();
      for (;;) {
        let next: Timer | undefined;
        for (const x of timers) if (x.at <= end && (!next || x.at < next.at || (x.at === next.at && x.id < next.id))) next = x;
        if (!next) break;
        const n = next;
        timers = timers.filter(x => x !== n);
        t = n.at;
        n.fn();
        await flush();
      }
      t = end;
      await flush();
    }
  };
}
module.exports = { fakeClock };
