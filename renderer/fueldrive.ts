// SlotForge Grid, race systems rework FF1–FF4 (docs/previews/race-systems-fuel-failures.html, option A): the fuel a car really used.
//   FF1 on oXigen the fuel is the trigger, added up as the car drives: every trigger sample of the binding (about four a second, car.thr)
//       burns at its own rate (40 % of the fuel per lap at no trigger, 100 % at 75 %, 120 % at full trigger) for its time, against the car's
//       usual lap (the median of its clean laps, refLap): a lap uses the fuel per lap × Σ(rate × time) / that lap, so time standing still
//       costs fuel too (review WT1: not the mean rate, which made a stop cheaper). While the car is off the slot it burns nothing (no current reaches it); a car
//       that stands in the pit lane with the trigger at 0 burns at idle, as a real engine would. The tank falls while the car runs (the
//       gauge moves smoothly, not once a lap). Where the samples do not cover the lap (a lost link), the lap's mean trigger is used (O10)
//   FF2 on Carrera the Control Unit's own tank (0–14) is the fuel by default (carreraui.ts options)
//   FF3 refuelling is held: the stop starts when the car stands still in the pit lane (not after a 2 s block), the car is held at 0 % while
//       the fuel goes in at the refuel rate, and released when the tank is full and the other work of the stop is done. On oXigen the round
//       button ends the refuelling early: the car leaves with what is in. Carrera refuels by itself in the pit lane (no hold)
//   FF4 fuel weight on by default: a full tank costs 4 % top speed, fading as it empties (carcontrol.ts DEFAULTS.fuelWeight)
// Pure functions over a car and the race setup; the engine (engine.ts) calls them. Tested in Node (tests/racesystemsfuel.test.ts).
const FuelDriveLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  'use strict';
  const DF = (): typeof DeviceFactsLib => root.DeviceFacts || require!('./devicefacts.js');
  /** the rate of no trigger and of full trigger (× the fuel per lap); 75 % trigger is 1 */
  const IDLE = 0.4,
    FULL = 1.2;
  /** a gap between two samples longer than this is not covered (a pause, a lost link) */
  const GAP_MS = 1000;
  /** a lap whose samples cover less than this share of its time falls back to its mean trigger */
  const COVER = 0.5;
  /** a device that can report a crossing this late (ms): what the car burnt after the line is taken out of the lap again (cut) */
  const LATE_MS = 1000,
    TAIL_MS = 4000;
  const r3 = (n: number) => Math.round(n * 1000) / 1000;
  /** the fuel rate of a trigger t (0–1): 0.4 at none, 1 at 75 %, 1.2 at full (the same line as the engine's O10 factor) */
  const rateOf = (t: number) => r3(Math.max(IDLE, Math.min(FULL, IDLE + 0.8 * t)));

  /** what the race gets of the fuel rules of a setup on a device: { fuelDrive, fuelLate, refuelHold }, where the device does them (devicefacts.ts) */
  function raceConfig(setup: Partial<SF.RaceSetup> | null | undefined, device: string | null | undefined) {
    const s = (setup || {}) as Record<string, unknown>,
      f = DF().of(device, s);
    return {
      fuelDrive: DF().use(f, 'fuelTrigger') && s.fuelThrottle !== 'off' && s.fuelCount !== 'lap',
      ...(DF().use(f, 'fuelTrigger') && f.lateMs >= LATE_MS ? { fuelLate: true } : {}),
      refuelHold: DF().use(f, 'refuelHold') && s.refuelHold !== 'off'
    };
  }
  /** the trigger of car c now as a share (0–1), or null when the device says none (car.thr: %, from the binding) */
  const triggerOf = (c: Partial<SF.Car> | null | undefined) =>
    c && typeof c.thr === 'number' && Number.isFinite(c.thr) ? Math.max(0, Math.min(1, c.thr / 100)) : null;
  /**
   * (FF1) car c drove from its last sample to t: the time is added to the lap, at the rate of the trigger it had (none while off the slot).
   * off: the car is off the slot now. A gap longer than GAP_MS, or no trigger at all, is not covered. late: the device reports crossings late, so
   * t can lie before the last sample (it changes nothing then), and the last seconds are kept for cut()
   */
  function step(c: Partial<SF.Car> | null | undefined, t: number, off: boolean, late = false) {
    if (!c || !Number.isFinite(t)) return;
    const fd = (c.fd = c.fd || { at: t, s: 0, ms: 0 });
    const dt = t - fd.at;
    if (late && dt <= 0) return;
    fd.at = t;
    if (!(dt > 0) || dt > GAP_MS) return;
    const tr = triggerOf(c);
    if (tr === null && !off) return;
    const rate = off ? 0 : rateOf(tr as number);
    fd.s = r3(fd.s + rate * dt);
    fd.ms = Math.round(fd.ms + dt);
    if (late) fd.tail = [...(fd.tail || []).filter(x => x[1] > t - TAIL_MS), [t - dt, t, rate]];
  }
  /** (a crossing at t that was reported late) what was added after t is taken out of the lap: the start of the next one, null when t is now */
  function cut(c: Partial<SF.Car> | null | undefined, t: number): SF.FuelDrive | null {
    const fd = c && c.fd;
    if (!fd || !(t < fd.at)) return null;
    const next: SF.FuelDrive = { at: fd.at, s: 0, ms: 0, tail: [] };
    for (const [from, to, rate] of fd.tail || []) {
      const a = Math.max(from, t);
      if (!(to > a)) continue;
      next.s = r3(next.s + rate * (to - a));
      next.ms = Math.round(next.ms + (to - a));
      next.tail!.push([a, to, rate]);
    }
    fd.s = r3(Math.max(0, fd.s - next.s));
    fd.ms = Math.max(0, fd.ms - next.ms);
    return next;
  }
  /** (review WT1) the car's usual lap, the reference its burn is counted against: the median of its last clean laps (ok(k): lap k is clean),
   * else its last lap, else fallback (0: none) */
  function refLap(c: Partial<SF.Car> | null | undefined, ok?: (k: number) => boolean, fallback = 0) {
    const laps = (c && Array.isArray(c.laps) ? c.laps : []) as number[],
      bad = (c && Array.isArray(c.bad) ? c.bad : []) as boolean[],
      pits = (c && Array.isArray(c.pitLaps) ? c.pitLaps : []) as number[],
      clean: number[] = [];
    for (let k = laps.length - 1; k >= 0 && clean.length < 10; k--)
      if (laps[k] > 0 && !bad[k] && !pits.includes(k) && (!ok || ok(k))) clean.push(laps[k]);
    if (clean.length) {
      clean.sort((a, b) => a - b);
      const m = clean.length >> 1;
      return clean.length % 2 ? clean[m] : (clean[m - 1] + clean[m]) / 2;
    }
    return laps.length && laps[laps.length - 1] > 0 ? laps[laps.length - 1] : fallback;
  }
  /** (FF1) the factor of the fuel per lap of a lap of lapMs from what was added up: Σ(rate × time) over the car's usual lap refMs (review
   * WT1; time off the slot is covered, at 0), or null when the samples cover less than half of the lap (the lap's mean trigger is used) */
  function lapRate(fd: SF.FuelDrive | null | undefined, lapMs: number, refMs?: number) {
    if (!fd || !(lapMs > 0) || !(fd.ms >= lapMs * COVER)) return null;
    return r3(fd.s / (refMs && refMs > 0 ? refMs : lapMs));
  }
  /** a new lap: nothing added up yet (from t) */
  function reset(c: Partial<SF.Car> | null | undefined, t: number) {
    if (c) c.fd = { at: Number.isFinite(t) ? t : 0, s: 0, ms: 0 };
  }
  /** (FF1) what the car burnt of this lap so far, for the gauge: perLap × the rates so far over the car's usual lap refMs (refLap; 0 before
   * a lap), the same reference the line charges against, so the gauge and the line agree (review WT1) */
  function burnt(c: Partial<SF.Car> | null | undefined, perLap: number, refMs?: number) {
    const fd = c && c.fd,
      ref = refMs !== undefined ? refMs : refLap(c);
    if (!fd || !(ref > 0) || !(perLap > 0)) return 0;
    return (perLap * fd.s) / ref;
  }

  // ---- FF3 the held refuelling ----
  /** whether the work of a held stop is done: the fuel (full, or ended by the button), the repair and the tyres */
  const holdDone = (w: { fuel: boolean; repair: boolean; tyres: boolean }) => w.fuel && w.repair && w.tyres;
  /** what Race Control says of a car held for its refuelling: "74 / 120 · full in 4.6 s" */
  function holdText(fuel: number | null, tank: number, rate: number) {
    if (fuel === null || !(tank > 0)) return '';
    const left = rate > 0 ? Math.max(0, (tank - fuel) / rate) : Infinity;
    return `${Math.floor(fuel)} / ${Math.round(tank)}${Number.isFinite(left) && left > 0 ? ` · full in ${left.toFixed(1)} s` : ''}`;
  }

  // ---- the race setup's summary "What an incident costs" (incidentledger.ts costs) ----
  const IL: typeof IncidentLedgerLib | null =
    (typeof module !== 'undefined' ? require!('./incidentledger.js') : root.IncidentLedger) || null;
  if (IL)
    IL.costs.add('fuel', 'Fuel', o => {
      const s = (o.setup || {}) as Record<string, unknown>;
      if (!s.fuelRules) return null;
      const out: SF.IncidentCostLine[] = [],
        // (what the timing hardware in use does; none chosen: every line)
        none = !DF().isDevice(DF().chosen()),
        f = DF().of(DF().chosen(), s),
        fits = (u: SF.DeviceUse) => none || DF().use(f, u);
      // (only a device that says when a car is off the slot knows that it burns nothing there)
      if (s.fuelThrottle !== 'off' && fits('fuelTrigger') && (none || f.deslots))
        out.push({ system: 'Fuel', incident: 'Time off the slot (oXigen)', cost: 'no fuel: the tank follows the trigger' });
      if (s.refuelHold !== 'off' && fits('refuelHold'))
        out.push(
          !none && f.callHow === 'double'
            ? { system: 'Fuel', incident: 'A refuelling stop', cost: 'held until the tank is full; the brake button ends it' }
            : { system: 'Fuel', incident: 'A refuelling stop (oXigen)', cost: 'held until the tank is full; the round button ends it' }
        );
      return out;
    });

  const api = { IDLE, FULL, GAP_MS, COVER, rateOf, raceConfig, triggerOf, step, cut, refLap, lapRate, reset, burnt, holdDone, holdText };
  root.FuelDrive = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var FuelDrive: typeof FuelDriveLib;
