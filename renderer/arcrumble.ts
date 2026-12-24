'use strict';
// SlotForge Grid: the controllers of the Scalextric Pro (ARC Pro) rumble (docs/previews/kers-and-more.html 2). The driver feels what happens: the
// first eight signals are those of the Scalextric app's guide, KERS and the flags are Grid's own.
// - SIGNALS: what a signal is called and feels like, and its steps [strength 0-1, how long (ms)]. A step is never shorter than 150 ms: a write to
//   the powerbase takes about a tenth of a second
// - options(): what the device page saved (arcOptions.rumble), with the defaults for what is missing
// - createPlayer(): plays a signal on a controller through set(n, 0-255); a new signal takes the place of the one that is playing
// - ofEvent(): the signal of an event of the race log
const ArcRumbleLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  type Step = readonly [number, number];
  type Signal = { key: string; name: string; feel: string; own?: boolean; off?: boolean; steps: readonly Step[] };
  const times = (n: number, ...s: Step[]) => Array.from({ length: n }, () => s).flat();
  const SIGNALS: readonly Signal[] = [
    { key: 'green', name: 'Green light', feel: 'Slow, heavy beats', steps: times(3, [1, 300], [0, 300]) },
    { key: 'pit', name: 'Pit stop starts', feel: 'Gentle, like an idling engine', steps: times(4, [0.4, 250], [0, 250]) },
    { key: 'tyres', name: 'Tyres changed', feel: 'One short, fast burst', steps: [[0.9, 300]] },
    { key: 'full', name: 'Tank is full', feel: 'Fast, like revving', steps: times(3, [1, 200], [0.4, 150]) },
    { key: 'low', name: 'Fuel is low', feel: 'Gentle, once a second', steps: times(3, [0.4, 250], [0, 750]) },
    {
      key: 'empty',
      name: 'Tank is empty or a puncture',
      feel: 'Long and short bursts',
      steps: times(2, [0.9, 600], [0, 150], [0.9, 200], [0, 150])
    },
    { key: 'failure', name: 'Car failure', feel: 'Low and long', steps: [[0.5, 1500]] },
    {
      key: 'rain',
      name: 'It starts to rain',
      feel: 'Heavy, like thunder',
      off: true,
      steps: [
        [1, 500],
        [0.5, 300],
        [1, 400],
        [0.3, 500]
      ]
    },
    { key: 'kers', name: 'KERS is charged', feel: 'Two short taps', own: true, steps: times(2, [0.8, 200], [0, 150]) },
    { key: 'flag', name: 'Yellow or red flag', feel: 'Three short taps', own: true, steps: times(3, [0.8, 200], [0, 150]) }
  ];
  const DEFAULT_STRENGTH = 70;
  function options(o: SF.ArcRumbleOptions | null | undefined) {
    const s = Number(o?.strength);
    return {
      on: o?.on !== false,
      strength: Number.isFinite(s) && s > 0 ? Math.max(20, Math.min(100, Math.round(s))) : DEFAULT_STRENGTH,
      off: Array.isArray(o?.off) ? o.off.map(String) : SIGNALS.filter(x => x.off).map(x => x.key)
    };
  }
  type Timers = { setTimeout(f: () => void, ms: number): unknown; clearTimeout(id: unknown): void };
  function createPlayer(o: { clock: Timers; set: (n: number, value: number) => void; options: () => ReturnType<typeof options> }) {
    const playing = new Map<number, { key: string; timer: unknown }>();
    function stop(n: number) {
      const p = playing.get(n);
      if (!p) return;
      o.clock.clearTimeout(p.timer);
      playing.delete(n);
      o.set(n, 0);
    }
    /** a signal on controller n. try: also when it is switched off (the page's Try it). False: not played */
    function play(n: number, key: string, tryIt = false) {
      const sig = SIGNALS.find(x => x.key === key),
        opt = o.options();
      if (!sig || (!tryIt && (!opt.on || opt.off.includes(key))) || playing.get(n)?.key === key) return false;
      const was = playing.get(n);
      if (was) o.clock.clearTimeout(was.timer);
      const step = (k: number) => {
        const s = sig.steps[k];
        if (!s) return stop(n);
        o.set(n, Math.round((255 * s[0] * opt.strength) / 100));
        playing.set(n, { key, timer: o.clock.setTimeout(() => step(k + 1), s[1]) });
      };
      step(0);
      return true;
    }
    return { play, stop, stopAll: () => [...playing.keys()].forEach(stop) };
  }
  /** the signal of an event of the race log (engine.ts, arcrace.ts), '' for none. car -1: every controller */
  function ofEvent(e: { type: string; flag?: unknown; state?: unknown; was?: unknown; name?: unknown }) {
    switch (e.type) {
      case 'pitstart':
        return 'pit';
      case 'tyrefresh':
        return 'tyres';
      case 'refuelfull':
        return 'full';
      case 'outoffuel':
      case 'tyreworn':
        return 'empty';
      case 'failure':
        return /punctur|blow/i.test(String(e.name || '')) ? 'empty' : 'failure';
      case 'weather':
        return e.state === 'wet' && e.was !== 'wet' ? 'rain' : '';
      case 'kers-full':
        return 'kers';
      case 'raceflag':
        return e.flag === 'yellow' || e.flag === 'red' ? 'flag' : 'green';
      default:
        return '';
    }
  }
  const api = { SIGNALS, options, createPlayer, ofEvent };
  root.ArcRumble = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
