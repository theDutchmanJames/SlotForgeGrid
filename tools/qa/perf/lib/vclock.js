'use strict';
// A virtual clock for sped-up device runs in Node. install() replaces the global timer functions; advance(ms) runs every timer that falls due,
// in order, with the promise jobs (web streams, async functions) drained after each one through the real setImmediate. Pass vc.now as the
// `now` option of the links, sims and engine, so every clock in the run is the virtual one.
//   const vc = createClock({ minDelay: 1 }); vc.install(); ... await vc.advance(60000); vc.uninstall();
// minDelay: the least delay of a timer (Node clamps 0 to 1 ms; Chromium clamps nested timers to 4 ms).
function createClock(o = {}) {
  const real = {
    setTimeout: globalThis.setTimeout,
    clearTimeout: globalThis.clearTimeout,
    setInterval: globalThis.setInterval,
    clearInterval: globalThis.clearInterval,
    setImmediate: globalThis.setImmediate
  };
  const minDelay = o.minDelay ?? 1;
  let t = o.start ?? 0,
    seq = 0;
  const timers = new Map(); // id -> { at, every, cb, args, seq }
  const stats = { fired: 0, maxLive: 0, created: 0 };
  class Handle {
    constructor(id) {
      this.id = id;
    }
    unref() {
      return this;
    }
    ref() {
      return this;
    }
    hasRef() {
      return true;
    }
    refresh() {
      return this;
    }
    [Symbol.toPrimitive]() {
      return this.id;
    }
  }
  const add = (cb, ms, args, every) => {
    const id = ++seq,
      d = Math.max(minDelay, Number(ms) || 0);
    timers.set(id, { at: t + d, every: every ? d : 0, cb, args, seq: id });
    stats.created++;
    if (timers.size > stats.maxLive) stats.maxLive = timers.size;
    return new Handle(id);
  };
  const clear = h => {
    if (h === null || h === undefined) return;
    timers.delete(typeof h === 'object' ? h.id : Number(h));
  };
  const fake = {
    setTimeout: (cb, ms, ...args) => add(cb, ms, args, false),
    clearTimeout: clear,
    setInterval: (cb, ms, ...args) => add(cb, ms, args, true),
    clearInterval: clear
  };
  const drain = async (rounds = 4) => {
    for (let k = 0; k < rounds; k++) await new Promise(r => real.setImmediate(r));
  };
  function next(limit) {
    let best = null;
    for (const [id, x] of timers)
      if (x.at <= limit && (!best || x.at < best[1].at || (x.at === best[1].at && x.seq < best[1].seq))) best = [id, x];
    return best;
  }
  const vc = {
    now: () => t,
    stats,
    get live() {
      return timers.size;
    },
    /** what is pending, by the source line that made it (for leak hunting) */
    install() {
      Object.assign(globalThis, fake);
      return vc;
    },
    uninstall() {
      Object.assign(globalThis, real);
    },
    real,
    drain,
    /** run the clock in small steps until the promise settles (an open() that waits on virtual timers) */
    async until(promise, stepMs = 5, maxMs = 60000) {
      let done = false,
        value,
        err;
      promise.then(
        v => ((done = true), (value = v)),
        e => ((done = true), (err = e))
      );
      for (let k = 0; k * stepMs < maxMs && !done; k++) await vc.advance(stepMs);
      if (err) throw err;
      if (!done) throw new Error('vclock.until: still pending after ' + maxMs + ' ms');
      return value;
    },
    /** run the clock forward by ms, firing the timers that fall due (each with its promise jobs drained) */
    async advance(ms, onStep) {
      const until = t + ms;
      for (;;) {
        const n = next(until);
        if (!n) break;
        const [id, x] = n;
        t = Math.max(t, x.at);
        if (x.every) {
          x.at += x.every;
          x.seq = ++seq; // (round robin among timers due at the same time)
        } else timers.delete(id);
        stats.fired++;
        try {
          x.cb(...(x.args || []));
        } catch (e) {
          console.error('[vclock] a timer threw:', e && e.stack ? e.stack : e);
        }
        await drain(2);
        if (onStep) onStep(t);
      }
      t = until;
      await drain(2);
    }
  };
  return vc;
}
module.exports = { createClock };
