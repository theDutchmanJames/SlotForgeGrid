// Solo (2.5.2): you alone on the track, one driver and one car. The race setup is of the kind Solo (sessionType 'solo'); the race runs and is saved as a
// Free practice with solo: true, so results, records and statistics treat it as practice.
// (SlotForge Grid, phase 6) single-car practice: a digital car changes lanes by itself, so there is no entry per lane and no lane switch any more
// (the old setting soloSwitch is not read). The one entry is car slot 0 (Car 1, its controller from the pairing); widgets marked follow (Layout
// Editor: "Followed") show that car. Pure: no page, no settings store.
// (TypeScript, phase 2) the race, its cars, the setup and the systems are typed in a later step, when the files that use the engine are converted:
// until then they are untyped (the race object R is any)
const SoloLib = (function (root: any) {
  // any: the page's global object (window), given Solo below
  const on = (setup: { sessionType?: unknown; solo?: unknown } | null | undefined) =>
    !!setup && (setup.sessionType === 'solo' || setup.solo === true);
  // the setup as the race runs it: a Free practice that knows it is a solo session
  // (audit 2026-11) no race systems: a Solo setup does not ask for them, and a value left from when it was another kind is not used
  const NO_SYSTEMS = {
    fuelRules: '',
    penaltySystem: '',
    damageSystem: '',
    safetyCar: '',
    tyreWear: '',
    weather: '',
    pushSave: '',
    resourceSystem: '',
    multiClass: '',
    bop: '',
    bopSystem: '',
    practiceBy: '', // (Solo runs until it is stopped)
    fuel: '' // (follow-up audit: the fuel switch of before the fuel systems)
  };
  const effective = <S extends { sessionType?: unknown } | null | undefined>(setup: S) =>
    setup && setup.sessionType === 'solo' ? { ...setup, ...NO_SYSTEMS, sessionType: 'practice', solo: true } : setup;
  // the car slot of the one Solo entry: Car 1
  const SLOT = 0;
  // a layout with its followed widgets on the followed car slot (a widget keeps its own slot for every other race)
  const layout = (lay: SF.WidgetLayout | null | undefined, lane: number) =>
    !lay || !Array.isArray(lay.widgets) || !lay.widgets.some(w => w && w.follow)
      ? lay
      : { ...lay, widgets: lay.widgets.map(w => (w && w.follow ? { ...w, lane } : w)) };

  // how the session went, by car, from the cars of the race as it ends: { rows: [{ lane (car slot 1, 2 ...), carId, carName, laps, best, avg }], all }.
  // (a Solo of before phase 6 kept a row per lane; it still shows, without its lanes)
  // A lap that was taken out, is invalid, too slow or a pit lap does not count for the best and the average (as everywhere else); it is a lap driven.
  function table(cars: SF.Car[] | null | undefined) {
    const sum = (a: number[]) => a.reduce((x: number, y: number) => x + y, 0),
      allTimes: number[] = [];
    let allLaps = 0;
    const rowsOut = (cars || [])
      .map((c: SF.Car) => {
        const gone = new Set(c.removed || []),
          bad = new Set([...(c.invalid || []), ...(c.pitLaps || [])]);
        const kept = (c.laps || []).map((t: number, n: number) => ({ t, n })).filter(x => !gone.has(x.n));
        const good = kept.filter(x => !(c.bad || [])[x.n] && !bad.has(x.n) && Number.isFinite(x.t) && x.t > 0).map(x => x.t);
        allLaps += kept.length;
        allTimes.push(...good);
        return {
          lane: (Number(c.lane) || 0) + 1,
          carId: c.carId || '',
          carName: c.carName || '',
          laps: kept.length,
          best: good.length ? Math.min(...good) : null,
          avg: good.length ? Math.round(sum(good) / good.length) : null
        };
      })
      .filter(r => r.laps > 0)
      .sort((x, y) => x.lane - y.lane);
    return {
      rows: rowsOut,
      all: {
        laps: allLaps,
        best: allTimes.length ? Math.min(...allTimes) : null,
        avg: allTimes.length ? Math.round(sum(allTimes) / allTimes.length) : null
      }
    };
  }
  // the same as a table for the results (esc: makes text safe; time: a lap time as text; who: the driver's name for the last row)
  function tableHtml(
    t: ReturnType<typeof table> | null | undefined,
    esc: (v: unknown) => string,
    time: (ms: number) => string,
    who: string
  ) {
    if (!t || !t.rows.length) return '';
    const tm = (v: unknown) => (Number.isFinite(v) ? esc(time(v as number)) : '–');
    return (
      '<table class="fields solo-cars"><thead><tr><th>Car</th><th>Laps</th><th>Best</th><th>Average</th></tr></thead><tbody>' +
      t.rows
        .map(r => `<tr><td>${esc(r.carName || '(no car)')}</td><td>${r.laps}</td><td>${tm(r.best)}</td><td>${tm(r.avg)}</td></tr>`)
        .join('') +
      `<tr class="solo-all"><td><b>${esc(who || 'All laps')}</b></td><td><b>${t.all.laps}</b></td><td><b>${tm(t.all.best)}</b></td><td><b>${tm(t.all.avg)}</b></td></tr></tbody></table>`
    );
  }

  const withoutSystems = <S extends object | null | undefined>(setup: S) => (setup ? { ...setup, ...NO_SYSTEMS } : setup); // (audit 2026-11: a Time Token Session asks for no race systems either)
  const api = { on, effective, withoutSystems, SLOT, layout, table, tableHtml };
  root.Solo = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var Solo: typeof SoloLib;
