// SlotForge Grid: the laps, pit stops and speed-trap readings of a Scalextric Pro (ARC Pro) powerbase, rebuilt from its round-robin Slot packets.
// Pure logic: no I/O, no timers (the base clock comes from the Throttle packets, updateClock).
// How the powerbase reports crossings: per car it keeps only the LATEST start/finish time of each lane and the latest second-sensor time of each
// lane, and it reports one car every 300 ms (each car about every 1.8 s). So:
// - a lap = the car's newest crossing (the later of its two lanes) going up; lap time = new − previous (× 10 ms), at the base's 0.01 s
// - the same value again is the round-robin repeating itself; a value going back is a clock reset (state 0/1, a power cycle): a new epoch
// - two crossings inside one rotation, or during a link drop, lose a lap. It cannot be got back, so such a lap is flagged for the Race Director:
//   longer than suspectFactor × the car's best clean lap ('possibleMissedLap'), or across a link drop ('acrossLinkGap'). A flagged lap never
//   becomes the car's best. Crossings the base held through a drop are counted on reconnect, against the baselines kept from before it
// - the first lap from a zeroed start (green) is timed from green, but it starts where the car stood on the grid: it is never the car's best
// - crossings closer than the minimum lap time are ignored and keep the earlier baseline (a de-slot near the line)
// - the pit lane (the device page's choice, pit): 'zone' (the default) a car that crossed the line and stands before the second sensor for
//   pitStopMs (3 s: longer than one 1.8 s rotation of the reports) is in the pits, the second sensor ends the stop (it works whether that sensor is on the powerbase or at the pit-lane exit);
//   Both sensors keep their times, so what one report brings afterwards is known too: a stop of 3 s that began and ended between two reports, and a
//   slow pass, zonePassMs (1 s) or more from the line to the second sensor ('zonePass': a car at race speed takes a few tenths). That is how a
//   drive-through is served here
//   'around' the pit lane goes around the powerbase: a pass of the second sensor without the line just before it is a lap through the pit lane
//   ('pitLap'); 'none' no pit events
const ArcLapsLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const P: typeof ArcProtocolLib = typeof module !== 'undefined' ? require!('./arcprotocol.js') : root.ArcProtocol;
  const TICK_MS = P.TICK_MS;
  /** a pass of the second sensor this soon after the line is the same pass through the powerbase (ticks: 2 s) */
  const SAME_PASS_TICKS = 200;
  /** (the speed trap) the sensors less than this many ticks apart (20 ms) say nothing about a speed: the clock counts in steps of one tick */
  const TRAP_MIN_TICKS = 2;
  type CarState = {
    /** the newest start/finish crossing taken (ticks); null before the first packet in this epoch */
    finish: number | null;
    sensor2: number | null;
    laps: number;
    bestLapTicks: number | null;
    /** the lap in progress started before a link gap ended */
    gapPending: boolean;
    /** the next lap is the first from a zeroed start (green): it is timed from green, never the best, never flagged */
    firstLap: boolean;
    pitSince: number | null;
  };
  const freshCar = (): CarState => ({
    finish: null,
    sensor2: null,
    laps: 0,
    bestLapTicks: null,
    gapPending: false,
    firstLap: false,
    pitSince: null
  });
  const newest = (pair: readonly [number, number]): { ticks: number; lane: 1 | 2 } =>
    pair[1] > pair[0] ? { ticks: pair[1], lane: 2 } : { ticks: pair[0], lane: 1 };

  function createTracker(options: SF.ArcLapTrackerOptions = {}) {
    const opts: Required<SF.ArcLapTrackerOptions> = {
      minLapMs: 2000,
      suspectFactor: 1.8,
      sensorOrder: 'finishFirst',
      sensorDistanceM: null,
      pitStopMs: 3000,
      zonePassMs: 1000,
      pit: 'zone',
      ...Object.fromEntries(Object.entries(options).filter(([, v]) => v !== undefined))
    };
    let cars: CarState[] = Array.from({ length: P.CAR_COUNT }, freshCar),
      clockTicks = 0;

    /** a race starts. zeroedClock: the clock was zeroed by state 1, so every baseline is 0 and the first crossing after green is lap 1, timed from
     * the start; else the first crossing only starts the timing */
    function startRace(zeroedClock: boolean) {
      cars = Array.from({ length: P.CAR_COUNT }, () => {
        const c = freshCar();
        if (zeroedClock) {
          c.finish = 0;
          c.sensor2 = 0;
          c.firstLap = true;
        }
        return c;
      });
    }
    /** the link dropped: every lap in progress is flagged when it completes (the baselines stay, so held crossings still count) */
    function markLinkGap() {
      for (const c of cars) c.gapPending = true;
    }
    /** the base clock (Throttle, every 300 ms): it drives the pit-zone stops */
    function updateClock(nowTicks: number): SF.ArcLapEvent[] {
      clockTicks = nowTicks;
      const events: SF.ArcLapEvent[] = [];
      cars.forEach((c, i) => checkPit(i + 1, c, events));
      return events;
    }
    /** every Slot packet */
    function onSlot(p: SF.ArcSlotPacket): SF.ArcLapEvent[] {
      const events: SF.ArcLapEvent[] = [],
        c = cars[p.car - 1];
      if (!c) return events;
      const fin = newest(p.finishTicks),
        s2 = newest(p.sensor2Ticks);
      // ---- start/finish
      if (c.finish === null) {
        if (fin.ticks > 0) {
          c.finish = fin.ticks;
          events.push({ type: 'firstCrossing', car: p.car, atTicks: fin.ticks, lane: fin.lane });
        }
      } else if (fin.ticks < c.finish) {
        c.finish = fin.ticks;
        c.sensor2 = s2.ticks;
        c.pitSince = null;
        events.push({ type: 'clockReset', car: p.car, atTicks: fin.ticks });
        return events;
      } else if (fin.ticks > c.finish) {
        const lapTicks = fin.ticks - c.finish;
        if (lapTicks * TICK_MS < opts.minLapMs) events.push({ type: 'ignoredShortLap', car: p.car, lapTicks, atTicks: fin.ticks });
        else lap(p.car, c, lapTicks, fin.ticks, fin.lane, events);
      }
      // ---- the second sensor
      if (c.sensor2 === null) c.sensor2 = s2.ticks;
      else if (s2.ticks > c.sensor2) {
        const crossed = fin.ticks > c.sensor2; // (the line since its last pass of this sensor: not a line crossing that was missed)
        c.sensor2 = s2.ticks;
        const lineBefore = fin.ticks > 0 && fin.ticks <= s2.ticks ? s2.ticks - fin.ticks : null;
        events.push({ type: 'sensor2', car: p.car, atTicks: s2.ticks, lane: s2.lane, afterFinishTicks: lineBefore });
        speedTrap(p.car, fin.ticks, s2.ticks, events);
        // (the pit zone) the time from the line to the second sensor: a stop no report showed while it lasted, or a slow pass
        if (opts.pit === 'zone' && opts.sensorOrder === 'finishFirst' && crossed && c.pitSince === null && lineBefore !== null) {
          const ms = lineBefore * TICK_MS;
          if (ms >= opts.pitStopMs) {
            c.pitSince = fin.ticks;
            events.push({ type: 'pitStopStart', car: p.car, sinceTicks: fin.ticks });
          } else if (ms >= opts.zonePassMs) events.push({ type: 'zonePass', car: p.car, sinceTicks: fin.ticks, atTicks: s2.ticks });
        }
        // (the pit lane around the powerbase) the second sensor without the line just before it: the car came through the pit lane
        if (opts.pit === 'around' && (lineBefore === null || lineBefore > SAME_PASS_TICKS) && c.finish !== null && s2.ticks > c.finish) {
          const lapTicks = s2.ticks - c.finish;
          if (lapTicks * TICK_MS >= opts.minLapMs) {
            c.laps += 1;
            c.finish = s2.ticks; // (the next lap is timed from the pit exit)
            c.gapPending = false;
            c.firstLap = false;
            events.push({ type: 'pitLap', car: p.car, lap: c.laps, lapTicks, atTicks: s2.ticks });
          }
        }
      }
      // ---- the pit zone: the stop ends when the exit sensor fires after it began
      if (opts.pit === 'zone' && c.pitSince !== null) {
        const exited = opts.sensorOrder === 'finishFirst' ? (c.sensor2 ?? 0) : (c.finish ?? 0);
        if (exited > c.pitSince) {
          events.push({ type: 'pitStopEnd', car: p.car, durationTicks: exited - c.pitSince, atTicks: exited });
          c.pitSince = null;
        }
      }
      checkPit(p.car, c, events);
      return events;
    }
    function lap(n: number, c: CarState, lapTicks: number, at: number, lane: 1 | 2, events: SF.ArcLapEvent[]) {
      const flags: SF.ArcLapFlag[] = [],
        first = c.firstLap;
      if (c.gapPending) flags.push('acrossLinkGap');
      if (!first && c.bestLapTicks !== null && lapTicks > c.bestLapTicks * opts.suspectFactor) flags.push('possibleMissedLap');
      const best = c.bestLapTicks;
      c.laps += 1;
      // (the first lap from green starts where the car stood on the grid: never the best)
      if (!first && !flags.length && (c.bestLapTicks === null || lapTicks < c.bestLapTicks)) c.bestLapTicks = lapTicks;
      c.finish = at;
      c.gapPending = false;
      c.firstLap = false;
      events.push({ type: 'lap', car: n, lap: c.laps, lapTicks, atTicks: at, lane, flags, bestTicks: best, first });
    }
    function speedTrap(n: number, finishTicks: number, sensor2Ticks: number, events: SF.ArcLapEvent[]) {
      const d = opts.sensorDistanceM;
      if (d === null || !(d > 0) || finishTicks <= 0) return;
      const dt = opts.sensorOrder === 'finishFirst' ? sensor2Ticks - finishTicks : finishTicks - sensor2Ticks;
      // (only a pass straight through the powerbase is a speed: a car that stopped in the pit zone has none)
      if (dt < TRAP_MIN_TICKS || dt * TICK_MS > 2000) return;
      events.push({ type: 'speedTrap', car: n, metresPerSecond: d / ((dt * TICK_MS) / 1000), atTicks: sensor2Ticks });
    }
    /** between the two sensors for longer than pitStopMs: a pit stop */
    function checkPit(n: number, c: CarState, events: SF.ArcLapEvent[]) {
      if (opts.pit !== 'zone' || c.pitSince !== null || c.finish === null || c.sensor2 === null) return;
      const entered = opts.sensorOrder === 'finishFirst' ? c.finish : c.sensor2,
        exited = opts.sensorOrder === 'finishFirst' ? c.sensor2 : c.finish;
      if (entered <= 0 || entered <= exited) return; // (not in the zone)
      if ((clockTicks - entered) * TICK_MS >= opts.pitStopMs) {
        c.pitSince = entered;
        events.push({ type: 'pitStopStart', car: n, sinceTicks: entered });
      }
    }
    const at = (n: number) => cars[n - 1] || freshCar();
    return {
      startRace,
      markLinkGap,
      updateClock,
      onSlot,
      lapsOf: (n: number) => at(n).laps,
      bestLapTicksOf: (n: number) => at(n).bestLapTicks,
      /** the car stands in the pit zone now */
      inPit: (n: number) => at(n).pitSince !== null,
      /** the minimum lap time and the pit lane can change between races (the track, the device page) */
      setOptions(o: Partial<SF.ArcLapTrackerOptions>) {
        Object.entries(o).forEach(([k, v]) => {
          if (v !== undefined) (opts as Record<string, unknown>)[k] = v;
        });
      },
      get options() {
        return { ...opts };
      }
    };
  }
  const api = { createTracker, SAME_PASS_TICKS };
  root.ArcLaps = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var ArcLaps: typeof ArcLapsLib;
