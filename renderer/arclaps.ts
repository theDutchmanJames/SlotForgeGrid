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
// - the pit stop (Scalextric's ARC PRO guide, "Pit lane guide"): the driver stops and holds the brake button; after pitStopMs (2 s) with the trigger
//   released it is a pit stop, anywhere on the track, and it began when the brake was pressed. It lasts until the brake is released and the trigger
//   pulled, and not while Grid holds the car (updateClock held). pit 'none': no pit events
// - a pit lane beside the powerbase takes the car around the line: the lap it stopped in is then about two laps long. The time it stood comes off
//   first (lap stoodTicks), so 'possibleMissedLap' on a lap with a stop in it is that missed lap, not the stop
const ArcLapsLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const P: typeof ArcProtocolLib = typeof module !== 'undefined' ? require!('./arcprotocol.js') : root.ArcProtocol;
  const TICK_MS = P.TICK_MS;
  /** a trigger up to this (of 63) is released; from TRIGGER_ON on it is pulled */
  const TRIGGER_OFF = 2,
    TRIGGER_ON = 5;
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
    /** the brake is held with the trigger released since then (ticks) */
    brakeSince: number | null;
    /** in a pit stop since then */
    pitSince: number | null;
    /** the stops that ended since the last crossing taken */
    stood: { from: number; to: number }[];
  };
  const freshCar = (): CarState => ({
    finish: null,
    sensor2: null,
    laps: 0,
    bestLapTicks: null,
    gapPending: false,
    firstLap: false,
    brakeSince: null,
    pitSince: null,
    stood: []
  });
  const newest = (pair: readonly [number, number]): { ticks: number; lane: 1 | 2 } =>
    pair[1] > pair[0] ? { ticks: pair[1], lane: 2 } : { ticks: pair[0], lane: 1 };

  function createTracker(options: SF.ArcLapTrackerOptions = {}) {
    const opts: Required<SF.ArcLapTrackerOptions> = {
      minLapMs: 2000,
      suspectFactor: 1.8,
      sensorOrder: 'finishFirst',
      sensorDistanceM: null,
      pitStopMs: 2000,
      pit: 'brake',
      ...Object.fromEntries(Object.entries(options).filter(([, v]) => v !== undefined))
    };
    let cars: CarState[] = Array.from({ length: P.CAR_COUNT }, freshCar);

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
    /** every Throttle packet (300 ms): the base clock, and the brake and trigger of each car, which make the pit stops. held: the cars Grid holds at
     * power 0 now: their stop goes on, whatever the driver presses */
    function updateClock(nowTicks: number, pads: { level: number; brake: boolean }[] = [], held: boolean[] = []): SF.ArcLapEvent[] {
      const events: SF.ArcLapEvent[] = [];
      if (opts.pit === 'none') return events;
      pads.forEach((p, k) => {
        const c = cars[k];
        if (!c) return;
        // (the clock was zeroed: what was held before counts from now)
        if (c.brakeSince !== null && c.brakeSince > nowTicks) c.brakeSince = null;
        if (c.pitSince !== null) {
          if (c.pitSince > nowTicks) c.pitSince = null;
          else if (!p.brake && p.level >= TRIGGER_ON && !held[k]) {
            events.push({ type: 'pitStopEnd', car: k + 1, durationTicks: nowTicks - c.pitSince, atTicks: nowTicks });
            c.stood.push({ from: c.pitSince, to: nowTicks });
            c.pitSince = null;
            c.brakeSince = null;
          }
          return;
        }
        if (!p.brake || p.level > TRIGGER_OFF) c.brakeSince = null;
        else if (c.brakeSince === null) c.brakeSince = nowTicks;
        else if ((nowTicks - c.brakeSince) * TICK_MS >= opts.pitStopMs) {
          c.pitSince = c.brakeSince;
          events.push({ type: 'pitStopStart', car: k + 1, sinceTicks: c.pitSince });
        }
      });
      return events;
    }
    /** how long the car stood in pit stops before a crossing at these ticks (a stop after it belongs to the next lap: the crossing is reported late) */
    function stoodBefore(c: CarState, at: number) {
      let n = c.pitSince !== null && c.pitSince < at ? at - c.pitSince : 0;
      for (const s of c.stood) if (s.from < at) n += Math.min(s.to, at) - s.from;
      c.stood = c.stood.filter(s => s.from >= at);
      return n;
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
        c.brakeSince = null;
        c.stood = [];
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
        c.sensor2 = s2.ticks;
        const lineBefore = fin.ticks > 0 && fin.ticks <= s2.ticks ? s2.ticks - fin.ticks : null;
        events.push({ type: 'sensor2', car: p.car, atTicks: s2.ticks, lane: s2.lane, afterFinishTicks: lineBefore });
        speedTrap(p.car, fin.ticks, s2.ticks, events);
      }
      return events;
    }
    function lap(n: number, c: CarState, lapTicks: number, at: number, lane: 1 | 2, events: SF.ArcLapEvent[]) {
      const flags: SF.ArcLapFlag[] = [],
        first = c.firstLap,
        stood = stoodBefore(c, at);
      if (c.gapPending) flags.push('acrossLinkGap');
      if (!first && c.bestLapTicks !== null && lapTicks - stood > c.bestLapTicks * opts.suspectFactor) flags.push('possibleMissedLap');
      const best = c.bestLapTicks;
      c.laps += 1;
      // (the first lap from green starts where the car stood on the grid: never the best)
      if (!first && !stood && !flags.length && (c.bestLapTicks === null || lapTicks < c.bestLapTicks)) c.bestLapTicks = lapTicks;
      c.finish = at;
      c.gapPending = false;
      c.firstLap = false;
      events.push({
        type: 'lap',
        car: n,
        lap: c.laps,
        lapTicks,
        atTicks: at,
        lane,
        flags,
        bestTicks: best,
        first,
        ...(stood ? { stoodTicks: stood } : {})
      });
    }
    function speedTrap(n: number, finishTicks: number, sensor2Ticks: number, events: SF.ArcLapEvent[]) {
      const d = opts.sensorDistanceM;
      if (d === null || !(d > 0) || finishTicks <= 0) return;
      const dt = opts.sensorOrder === 'finishFirst' ? sensor2Ticks - finishTicks : finishTicks - sensor2Ticks;
      // (only a pass straight through the powerbase is a speed: a car that stopped on it has none)
      if (dt < TRAP_MIN_TICKS || dt * TICK_MS > 2000) return;
      events.push({ type: 'speedTrap', car: n, metresPerSecond: d / ((dt * TICK_MS) / 1000), atTicks: sensor2Ticks });
    }
    const at = (n: number) => cars[n - 1] || freshCar();
    return {
      startRace,
      markLinkGap,
      updateClock,
      onSlot,
      lapsOf: (n: number) => at(n).laps,
      bestLapTicksOf: (n: number) => at(n).bestLapTicks,
      /** the car is in a pit stop now */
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
  const api = { createTracker, TRIGGER_OFF, TRIGGER_ON };
  root.ArcLaps = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var ArcLaps: typeof ArcLapsLib;
