// SlotForge Grid (plan §3 "Effective limit per car", §4): the race systems act on the cars. Every car gets the lowest top speed its sources
// allow, with every source kept, so the Race Director and the audio can say why:
//   retired (by the Race Director, damage or a failure) → 0 % (the car stops)
//   an empty tank → ccEmpty % until it refuels
//   damage level k (0, 1, 2 …) → 100 − ccDamage × (k + 1) %, never below 20 %
//   a failure → ccFailure %
//   Balance of Power, the weather and the tyres (the engine's signed percentages; negative = hindered) → 100 + their sum, when hindered
//   a rule plugin's speed cap (ruleplugin.ts speedCap, kept with the car's last counted lap) → that %
//   a held Service Stop (engine.ts car.pitHold) → 0 % until the stop is released, also with car control off: the car stays in the pit lane
//   a Time Token Session (tokens.ts): a car with no time bought, or whose time is up → 0 % until time is added, also with car control off
// The limit is a percentage of the top speed the device is set to (oXigen: the dongle's Max speed). Carrera has no live speed per car.
// Pure functions over the engine's cars and the race setup, so they are tested in Node.
const CarControlLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  'use strict';
  const DEFAULTS = { empty: 30, damage: 15, failure: 60 },
    FLOOR = 20; // (the lowest a damaged car goes: it can still limp to the pits)
  /** the car-control settings of a race setup, with the defaults for anything missing */
  function options(setup: Record<string, unknown> | null | undefined) {
    const s = setup || {},
      n = (v: unknown, d: number, max: number) =>
        v === '' || v === null || v === undefined || !Number.isFinite(Number(v)) ? d : Math.max(0, Math.min(max, Number(v)));
    return {
      on: s.carControl === 'on',
      empty: n(s.ccEmpty, DEFAULTS.empty, 100),
      damage: n(s.ccDamage, DEFAULTS.damage, 50),
      failure: n(s.ccFailure, DEFAULTS.failure, 100),
      bop: s.ccBop !== 'off'
    };
  }
  type Opts = ReturnType<typeof options>;
  // the speed cap a rule plugin asked for after the car's last counted lap (engine.ts keeps it in car.pluginLaps; ruleplugin.ts capOf), or null.
  // On Live Race and the phones the car has no pluginLaps: the race window sends the latest cap as car.ruleCap (liveshare.ts)
  const ruleCap = (car: Partial<SF.Car>) => {
    const v = Array.isArray(car.pluginLaps) ? car.pluginLaps[car.pluginLaps.length - 1]?.speedCap : car.ruleCap;
    return typeof v === 'number' && Number.isFinite(v) ? v : null;
  };
  type Source = { src: string; pct: number };
  const pctOf = (x: number) => Math.max(0, Math.min(100, Math.round(x)));
  /** the limit of one car: { pct, why } (why: every source that holds it below 100 %, lowest first). token: the car's Time Token state in a
   * Time Token Session ('idle', 'running', 'warning', 'out'; tokens.ts stateOf), nothing in any other race */
  function limitOf(car: Partial<SF.Car> | null | undefined, o: Opts, token?: string | null): { pct: number; why: Source[] } {
    const why: Source[] = [];
    if (token === 'idle' || token === 'out') why.push({ src: 'token', pct: 0 });
    if (car && car.pitHold && !car.done) why.push({ src: 'pithold', pct: 0 });
    // (oXigen race rules, oxigenrules.ts) a slow-down penalty or the push-to-pass field cap (car.ruleSlow), also with car control off
    if (car && car.ruleSlow && car.ruleSlow.pct < 100 && !car.done) why.push({ src: car.ruleSlow.src, pct: pctOf(car.ruleSlow.pct) });
    if (!car || !o.on) return { pct: why.length ? Math.min(...why.map(w => w.pct)) : 100, why };
    if (car.retired || car.dmgOut || car.failOut === 'retire') why.push({ src: 'retired', pct: 0 });
    if (car.outOfFuel) why.push({ src: 'fuel', pct: pctOf(o.empty) });
    if (Number.isInteger(car.dmgLvl) && (car.dmgLvl as number) >= 0 && o.damage > 0)
      why.push({ src: 'damage', pct: Math.max(FLOOR, pctOf(100 - o.damage * ((car.dmgLvl as number) + 1))) });
    if (car.fail) why.push({ src: 'failure', pct: pctOf(o.failure) });
    const rule = ruleCap(car);
    if (rule !== null && rule < 100) why.push({ src: 'rule', pct: pctOf(rule) });
    if (o.bop) {
      const fx = (Number(car.bop) || 0) + (Number(car.wx) || 0) + (Number(car.tw) || 0);
      if (fx < 0) why.push({ src: 'bop', pct: pctOf(100 + fx) });
    }
    why.sort((a, b) => a.pct - b.pct);
    return { pct: why.length ? why[0].pct : 100, why };
  }
  /** the limits of every car of a race, by car index */
  const limits = (cars: Partial<SF.Car>[] | null | undefined, setup: Record<string, unknown> | null | undefined) => {
    const o = options(setup);
    return (cars || []).map(c => limitOf(c, o));
  };
  /** the device value for a limit: pct of the top speed (0–255) */
  const speedValue = (pct: number, top = 255) =>
    Math.max(0, Math.min(255, Math.round((Math.max(0, Math.min(255, Number(top) || 0)) * pctOf(pct)) / 100)));
  const WORDS: Record<string, string> = {
    retired: 'retired',
    fuel: 'empty tank',
    damage: 'damage',
    failure: 'failure',
    bop: 'Balance of Power',
    rule: 'race rules',
    pithold: 'Service Stop',
    token: 'time is up',
    penalty: 'slow-down penalty',
    push: 'push-to-pass'
  };
  /** for a person: "70 % (damage, failure)", or "" at full speed */
  const words = (l: { pct: number; why: Source[] }) =>
    l.pct >= 100
      ? ''
      : `${l.pct} % (${l.why
          .filter(w => w.pct < 100)
          .map(w => WORDS[w.src] || w.src)
          .join(', ')})`;
  const api = { DEFAULTS, FLOOR, options, limitOf, limits, speedValue, words };
  root.CarControl = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var CarControl: typeof CarControlLib;
