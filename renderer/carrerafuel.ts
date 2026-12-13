// SlotForge Grid (C2, C15, C16; docs/previews/carrera-extras.html section 2 option A, carrera-apps-comparison.html "CU fuel" option A): the fuel
// strategy of a race on the Carrera Control Unit's own fuel. The CU reports each car's tank as 0-14 (14 = full [FW §4.5]); this module turns
// those readings into what a strategist needs, per CU address:
// - the drop per lap: a straight line through the fuel at each counted lap since the car last refuelled (at least two laps), so a noisy
//   step of the 0-14 scale does not swing it
// - the laps left on the fuel there is, and the box call: 'now' (the lap after next would run dry), 'soon' (box in n laps), 'ok', or 'end'
//   (enough to the end of the race)
// - refuelling: the fuel rising while the car is in the pit lane (from → to)
// - an empty tank (C15): the CU slows the car to throttle 10 of 15 and drops its crossings until it refuels [FW §4.3, §7.2]: no laps count
// - the starting fuel on the armed grid (C16): each driver's lane button lowers it by 2/14 while the lights are all red [FW §3.2]
// [FW] = firmware/hw8/docs/v339-logic.md (flatout). Pure, tested in Node (tests/carrerafuel.test.ts).
const CarreraFuelLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  'use strict';
  const FULL = 14;
  /** the box call margin: a car is told to box when it has this many laps of fuel left beyond the lap it is on */
  const MARGIN = 2;
  /** 'soon' from this many laps before the box lap */
  const SOON = 4;
  type Sample = { lap: number; fuel: number };
  type CarFuel = { samples: Sample[]; fuel: number | null; inPit: boolean; refuelFrom: number | null; start: number | null };
  /** what the strategy says about one car (also the car's dev fields, liveshare.ts) */
  type Strategy = {
    fuel: number | null;
    drop: number | null;
    lapsLeft: number | null;
    box: '' | 'now' | 'soon' | 'ok' | 'end' | 'refuel' | 'empty';
    boxIn: number | null;
    refuel: { from: number; to: number } | null;
    start: number | null;
  };
  // the slope of fuel against laps (fuel used per lap, positive), least squares
  function slope(s: Sample[]) {
    const n = s.length;
    if (n < 2) return null;
    let sl = 0,
      sf = 0;
    for (const x of s) {
      sl += x.lap;
      sf += x.fuel;
    }
    const ml = sl / n,
      mf = sf / n;
    let num = 0,
      den = 0;
    for (const x of s) {
      num += (x.lap - ml) * (x.fuel - mf);
      den += (x.lap - ml) * (x.lap - ml);
    }
    if (den <= 0) return null;
    const d = -num / den;
    return d > 0 ? d : null;
  }
  function create() {
    const cars = new Map<number, CarFuel>();
    const get = (a: number) => {
      let c = cars.get(a);
      if (!c) cars.set(a, (c = { samples: [], fuel: null, inPit: false, refuelFrom: null, start: null }));
      return c;
    };
    return {
      /** a reading of the CU's status: the fuel of the address (0-14), whether it is in the pit lane, whether the grid is armed (phase 1) */
      reading(a: number, fuel: number, inPit: boolean, armed: boolean) {
        const c = get(a),
          was = c.fuel;
        c.fuel = fuel;
        c.start = armed ? fuel : null;
        // refuelling: the fuel rises (in the pit lane, or at arming): the laps before it say nothing about the drop now
        if (was !== null && fuel > was) {
          if (inPit && c.refuelFrom === null) c.refuelFrom = was;
          c.samples = [];
        }
        if (!inPit) c.refuelFrom = null;
        c.inPit = inPit;
      },
      /** a counted lap of the address: lap = the car's laps so far, with the fuel the CU shows now */
      lap(a: number, lap: number) {
        const c = get(a);
        if (c.fuel === null) return;
        c.samples.push({ lap, fuel: c.fuel });
        if (c.samples.length > 12) c.samples.shift();
      },
      /** the strategy of one address; toGo: laps left in the race (null: a race by time, or none) */
      of(a: number, toGo: number | null = null): Strategy {
        const c = cars.get(a);
        if (!c || c.fuel === null) return { fuel: null, drop: null, lapsLeft: null, box: '', boxIn: null, refuel: null, start: null };
        const drop = slope(c.samples),
          lapsLeft = drop ? Math.floor(c.fuel / drop) : null,
          refuel = c.inPit && c.refuelFrom !== null && c.fuel > c.refuelFrom ? { from: c.refuelFrom, to: c.fuel } : null;
        let box: Strategy['box'] = '',
          boxIn: number | null = null;
        if (c.fuel === 0) box = 'empty';
        else if (refuel) box = 'refuel';
        else if (lapsLeft !== null) {
          boxIn = Math.max(0, lapsLeft - MARGIN);
          box = toGo !== null && toGo <= lapsLeft ? 'end' : boxIn === 0 ? 'now' : boxIn <= SOON ? 'soon' : 'ok';
        }
        return { fuel: c.fuel, drop: drop === null ? null : Math.round(drop * 100) / 100, lapsLeft, box, boxIn, refuel, start: c.start };
      },
      reset() {
        cars.clear();
      }
    };
  }
  /** the box call in words: "Box now", "Box in 4 laps", "Refuelling 7 → 14", "EMPTY · no laps", "OK to the end" */
  function words(s: Pick<Strategy, 'box' | 'boxIn' | 'refuel'>) {
    switch (s.box) {
      case 'now':
        return 'Box now';
      case 'soon':
        return `Box in ${s.boxIn} ${s.boxIn === 1 ? 'lap' : 'laps'}`;
      case 'refuel':
        return s.refuel ? `Refuelling ${s.refuel.from} → ${s.refuel.to}` : 'Refuelling';
      case 'empty':
        return 'EMPTY · no laps';
      case 'end':
        return 'OK to the end';
      case 'ok':
        return 'OK';
      default:
        return '';
    }
  }
  const api = { FULL, MARGIN, SOON, create, words, slope };
  root.CarreraFuel = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var CarreraFuel: typeof CarreraFuelLib;
