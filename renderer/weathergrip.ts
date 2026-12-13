// SlotForge Grid, race systems rework WT1–WT3 (docs/previews/race-systems-weather-tyres.html, option A): the weather as grip, at race time.
// The settings live in weather.ts (the grip table, Hinder through, wet tolerance, drying in steps: clean, gripOf, wetFactors, dryFrac); this
// file holds what the race does with them beside the engine:
//   WT2 wet tolerance: a deslot in the wet costs half the damage points (carry: the halves add up to whole points) and the free deslot limit
//       grows by half (Wx.wetFactors, read by Damage and Penalties alike)
//   WT3 the track dries in steps during Clearing (Wx.dryFrac): where Clearing began, from the race log
//   Carrera: rain slows the whole field one J0 step while Wet (it lifts halfway through Clearing), a worn set (WT5) and a failure (FF5) add
//   their own steps; cuSteps gives them per car for carrerarace.ts (the speed word, opt-in cuSlow and its switches)
// Pure; tested in Node (tests/racesystemsweather.test.ts).
const WeatherGripLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  'use strict';
  const Wx = () => (typeof module !== 'undefined' ? require!('./weather.js') : root.Wx);
  const TD = (): typeof TyreDriveLib | null => root.TyreDrive || (typeof module !== 'undefined' ? require!('./tyredrive.js') : null);
  const FA = (): typeof FailureActsLib | null => root.FailureActs || (typeof module !== 'undefined' ? require!('./failureacts.js') : null);
  /** the most J0 steps the race systems take from a car together */
  const CU_MAX = 3;
  /** (WT2) whole damage points from x points (a deslot × the wet factor): what is left over waits on the car for the next one */
  function carry(c: { wxRest?: number } | null | undefined, x: number) {
    if (!c || !(x > 0)) return 0;
    const total = x + (Number(c.wxRest) || 0),
      whole = Math.floor(total + 1e-9);
    c.wxRest = Math.round((total - whole) * 1e6) / 1e6;
    return whole;
  }
  /** (WT3) where the Clearing that runs now began: { lap (the leader's laps), at (ms of racing) } from the race log, or null */
  function clearingFrom(events: SF.RaceEvent[] | null | undefined) {
    const ev = events || [];
    for (let n = ev.length - 1; n >= 0; n--) {
      const e = ev[n];
      if (e && e.type === 'weather') return e.state === 'clearing' ? { lap: Number(e.lap) || 0, at: Number(e.at) || 0 } : null;
    }
    return null;
  }
  const on = (su: Record<string, unknown> | null | undefined, key: string) => !su || su[key] !== 'off';
  /**
   * (Carrera) the J0 steps the race systems take from car c now: the rain (every car, while Wet and in the first half of Clearing), a worn set
   * (under 10 %) and a failure (one, two for an engine failure). eng: the race (wxState, wxDry, tyrewear); su: the setup (cuSlowRain,
   * cuSlowTyres, cuSlowFail; each on unless 'off')
   */
  function cuSteps(c: Partial<SF.Car> | null | undefined, eng: Partial<SF.Race> | null | undefined, su?: Record<string, unknown> | null) {
    if (!c || !eng || c.done || c.retired) return { steps: 0, why: [] as string[] };
    const why: string[] = [];
    let steps = 0;
    const W = eng.weather as SF.WeatherSettings | null | undefined;
    if (on(su, 'cuSlowRain') && W && W.hinder) {
      const dry = typeof eng.wxDry === 'number' ? eng.wxDry : null;
      if (eng.wxState === 'wet' || (eng.wxState === 'clearing' && dry !== null && dry < 0.5)) {
        steps++;
        why.push('rain');
      }
    }
    const td = TD();
    if (td && on(su, 'cuSlowTyres') && eng.tyrewear && td.cuSteps(c, true)) {
      steps++;
      why.push('tyres');
    }
    const fa = FA();
    const f = fa && on(su, 'cuSlowFail') && eng.failures ? fa.cuSteps(c) : 0;
    if (f) {
      steps += f;
      why.push('failure');
    }
    return { steps: Math.min(CU_MAX, steps), why };
  }
  /** (Race Control) the weather in short for the bar: "Grip: wet table", "Deslots × 0.5", the cars on the wrong tyres */
  function pills(eng: Partial<SF.Race> | null | undefined) {
    const W = eng && (eng.weather as SF.WeatherSettings | null | undefined);
    if (!eng || !W) return [];
    const st = eng.wxState || 'dry',
      out: { text: string; tone: string }[] = [];
    if (W.hinder && W.grip)
      out.push({
        text:
          st === 'clearing' && typeof eng.wxDry === 'number'
            ? `Grip: drying ${Math.round(eng.wxDry * 100)} %`
            : `Grip: ${Wx().stateName(st).toLowerCase()} table`,
        tone: ''
      });
    const wf = Wx().wetFactors(W, st);
    if (wf.on) out.push({ text: `Deslots × ${wf.points}`, tone: 'warn' });
    // the cars still on slicks in the rain: one is named, more are counted
    const slicks = (eng.cars || []).filter(c => c && !c.done && st === 'wet' && Wx().classOf(c.tyre) === 'dry');
    if (slicks.length === 1) out.push({ text: `${slicks[0].driverName || 'Car ' + (slicks[0].lane + 1)} on slicks`, tone: 'bad' });
    else if (slicks.length > 1) out.push({ text: `${slicks.length} cars on slicks`, tone: 'bad' });
    return out;
  }

  /**
   * (Race Control) the chips of car i in the order of the race: held for its refuelling (with the fuel and "Release" to end it), the warning
   * lap of a failure, what a failure does now, the grip of its tyre in this weather and a worn set's brake (where they take anything)
   */
  function chips(eng: Partial<SF.Race> | null | undefined, i: number, t: number) {
    const c = eng && eng.cars ? eng.cars[i] : null,
      out: { text: string; kind: string; act?: string }[] = [];
    if (!c || c.done || c.retired) return out;
    if (c.refuelHold) {
      const FDl = root.FuelDrive || (typeof module !== 'undefined' ? require!('./fueldrive.js') : null),
        fuel = eng!.fuelOf ? eng!.fuelOf(i, t) : null,
        tank = eng!.tankOf ? eng!.tankOf(i) : 0,
        rate = c.pit && c.pit.rate ? c.pit.rate : eng!.fuel ? Number(eng!.fuel.rate) || 0 : 0;
      const full = fuel !== null && fuel !== undefined && Number(tank) > 0 && Number(fuel) >= Number(tank) - 1e-6;
      // (still filling: the fuel and when it is full; full, or ended: held for the rest of the stop, the repair or the tyres)
      out.push({
        text:
          full || (c.pit && c.pit.fuelEnd !== undefined)
            ? 'Held for the stop'
            : `Refuelling ${FDl ? FDl.holdText(fuel, tank, rate) : ''}`.trim(),
        kind: 'pit'
      });
      out.push({ text: 'Release', kind: 'call', act: 'refuelend' });
    }
    if (c.failWarn) out.push({ text: 'Sounds rough', kind: 'call' });
    const fa = FA(),
      act = fa && c.fail ? fa.act(c, {}) : null;
    if (act && act.phase !== 'flat')
      out.push({
        text:
          act.phase === 'brake'
            ? `${c.fail!.name.replace(/,.*$/, '')} · brake ${act.brake} %`
            : act.phase === 'limp'
              ? 'Limping to the pit lane'
              : `${c.fail!.name.replace(/,.*$/, '')} ${act.pct} %`,
        kind: 'dq'
      });
    const sp = 100 + (Number(c.wxs) || 0),
      br = Number.isFinite(Number(c.wxBrake)) ? Number(c.wxBrake) : 100;
    if (sp < 100 || br < 100) out.push({ text: `${Wx().tyreOf(c.tyre)?.code || c.tyre} ${sp} % · brake ${br}`, kind: '' });
    const tb = Number(c.twBrake);
    if (Number.isFinite(tb) && tb < 100) out.push({ text: `Worn · brake ${tb}`, kind: '' });
    return out;
  }

  // ---- the race setup's summary "What an incident costs" (incidentledger.ts costs) ----
  const IL: typeof IncidentLedgerLib | null =
    (typeof module !== 'undefined' ? require!('./incidentledger.js') : root.IncidentLedger) || null;
  if (IL)
    IL.costs.add('weather', 'Weather', o => {
      const rec = o.setup && o.setup.weather ? o.find('weathersystems', o.setup.weather) : null;
      if (!rec) return null;
      const W = Wx().clean(rec);
      if (!W.wetTol.on) return null;
      return {
        system: 'Weather',
        incident: 'A deslot in the wet',
        cost: `damage points × ${W.wetTol.points}, the free deslot limit × ${W.wetTol.free}`
      };
    });

  const api = { CU_MAX, carry, clearingFrom, cuSteps, pills, chips };
  root.WeatherGrip = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var WeatherGrip: typeof WeatherGripLib;
