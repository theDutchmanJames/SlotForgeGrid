// SlotForge Grid, race systems rework WT4–WT6 (docs/previews/race-systems-weather-tyres.html, option A): tyres wear from what the car did,
// and a worn set costs the brake as well as the speed.
//   WT4 the wear of a lap is the compound's base wear (in this weather), scaled by the trigger from 0.7 (no time at full throttle) to 1.3 (full
//       throttle all lap), plus 0.5 % of life per lane change and 2 % per deslot of that lap (a flat spot). On oXigen the trigger, the lane
//       changes and the deslots come from the incident ledger; on Carrera only the laps and the guessed deslots count. Where the trigger is
//       known it replaces Push & Save's lap-time multiplier. (Base Soft 4.5 %, full throttle 70 % of the lap, 3 lane changes, 1 deslot: 8.5 %)
//   WT5 the grip curve that sets the top speed sets the brake too, twice its effect (Soft at 10 %: 80 % and brake 60); on Carrera a set under
//       10 % costs one J0 step
//   WT6 the tyre temperature comes from the trigger and the lane changes (where the trigger is known); a cold out-lap brakes 10 lower
// Pure; the engine (engine.ts twLap, twRefresh) calls it. Tested in Node (tests/racesystemsweather.test.ts).
const TyreDriveLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  'use strict';
  /** a cold out-lap brakes this much lower (%) */
  const COLD_BRAKE = 10;
  /** (Carrera) a set under this much life runs one J0 step slower */
  const CU_WORN = 10;
  const r3 = (n: number) => Math.round(n * 1000) / 1000;
  /** what Tyre Wear's clean() gives a system saved before the rework */
  const NONE = { car: true, low: 0.7, high: 1.3, lane: 0.5, deslot: 2, brake: 'curve' };
  const drv = (d: SF.TyreDriveSettings | null | undefined) => d || NONE;
  /** (WT4) the trigger factor of a lap: low + (high − low) × the share of the lap at full throttle; null without the trigger or when wear is
   * counted by laps only */
  function triggerFactor(d: SF.TyreDriveSettings | null | undefined, tr: { mean: number; full: number } | null | undefined) {
    const x = drv(d);
    if (!x.car || !tr || !Number.isFinite(tr.full)) return null;
    return r3(x.low + ((x.high - x.low) * Math.max(0, Math.min(100, tr.full))) / 100);
  }
  /**
   * (WT4) the wear of one lap (% of life): base × mult × (the trigger factor, else the Push & Save factor ps) + per lane change + per deslot.
   * o: { base (the compound's wear in this weather), mult (the pace, the temperature and a rule plugin), ps, tr (the lap's trigger, or null),
   * lanes (the lap's lane changes, null where none are reported), deslots (the lap's deslots) }. Gives the wear and where it came from
   */
  function lapWear(
    d: SF.TyreDriveSettings | null | undefined,
    o: { base: number; mult?: number; ps?: number; tr?: { mean: number; full: number } | null; lanes?: number | null; deslots?: number }
  ) {
    const x = drv(d),
      trig = triggerFactor(x, o.tr),
      scaled = o.base * (o.mult ?? 1) * (trig !== null ? trig : (o.ps ?? 1)),
      lanes = x.car ? Math.max(0, Number(o.lanes) || 0) : 0,
      deslots = x.car ? Math.max(0, Number(o.deslots) || 0) : 0,
      extra = lanes * x.lane + deslots * x.deslot;
    return { wear: extra ? scaled + extra : scaled, base: o.base, trigger: trig, lanes, deslots, extra: r3(extra) };
  }
  /** (WT5) the brake of a set whose grip curve gives effect % (+ helped, − hindered): 100 + twice a hindrance; 100 when the brake stays */
  function brakeOf(d: SF.TyreDriveSettings | null | undefined, effect: number) {
    if (drv(d).brake !== 'curve' || !Number.isFinite(effect)) return 100;
    return Math.max(0, Math.min(100, Math.round(100 + 2 * Math.min(0, effect))));
  }
  /** (WT6) how hard the lap heated the tyre (−1 to 1, as Push & Save's intensity): the share at full throttle around the middle, a tenth per
   * lane change; null without the trigger */
  function heat(tr: { mean: number; full: number } | null | undefined, lanes: number | null | undefined) {
    if (!tr || !Number.isFinite(tr.full)) return null;
    return Math.max(-1, Math.min(1, r3((tr.full - 50) / 50 + 0.1 * Math.max(0, Number(lanes) || 0))));
  }
  /** (Carrera, WT5) the J0 steps of a worn set: one under 10 % */
  const cuSteps = (car: Partial<SF.Car> | null | undefined, on: boolean) =>
    on && car && Number.isFinite(Number(car.twLife)) && Number(car.twLife) < CU_WORN ? 1 : 0;
  /** where the wear of a lap came from, for a person: "4.5 % base, × 1.12 trigger, 3 lane changes +1.5 %, 1 deslot +2 % = 8.5 %" */
  function whyText(
    w: { base: number; trigger: number | null; lanes: number; deslots: number; wear: number } | null | undefined,
    d?: SF.TyreDriveSettings
  ) {
    if (!w) return '';
    const x = drv(d),
      n = (v: number) => String(Math.round(v * 10) / 10);
    return [
      `${n(w.base)} % base`,
      w.trigger !== null ? `× ${w.trigger.toFixed(2)} trigger` : '',
      w.lanes ? `${w.lanes} lane change${w.lanes === 1 ? '' : 's'} +${n(w.lanes * x.lane)} %` : '',
      w.deslots ? `${w.deslots} deslot${w.deslots === 1 ? '' : 's'} +${n(w.deslots * x.deslot)} %` : ''
    ]
      .filter(Boolean)
      .join(', ')
      .concat(` = ${n(w.wear)} %`);
  }

  // ---- the race setup's summary "What an incident costs" (incidentledger.ts costs) ----
  const IL: typeof IncidentLedgerLib | null =
    (typeof module !== 'undefined' ? require!('./incidentledger.js') : root.IncidentLedger) || null;
  const TW = () => (typeof module !== 'undefined' ? require!('./tyrewear.js') : root.TyreWear);
  if (IL)
    IL.costs.add('tyrewear', 'Tyre wear', o => {
      const rec = o.setup && o.setup.tyreWear ? o.find('tyrewearsystems', o.setup.tyreWear) : null;
      if (!rec) return null;
      const x = TW().cleanDrive(rec);
      if (!x.car) return null;
      const out: SF.IncidentCostLine[] = [];
      if (x.deslot > 0) out.push({ system: 'Tyre wear', incident: 'A deslot', cost: `+${x.deslot} % tyre wear (a flat spot)` });
      if (x.lane > 0) out.push({ system: 'Tyre wear', incident: 'A lane change (oXigen)', cost: `+${x.lane} % tyre wear` });
      return out;
    });

  const api = { COLD_BRAKE, CU_WORN, NONE, triggerFactor, lapWear, brakeOf, heat, cuSteps, whyText };
  root.TyreDrive = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var TyreDrive: typeof TyreDriveLib;
