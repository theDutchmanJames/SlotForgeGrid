// Swap Seats (2.5.0): a heat race where every car slot has its own car, and the drivers move from car to car, so they drive every car. The car is no excuse.
// (SlotForge Digital, phase 6) a "lane" here is a CAR SLOT (Car 1, Car 2 … and its controller from the pairing), not a physical lane: the heat plan shares
// the car slots out over the drivers as evenly as it can (heats.ts assignLanes), so the drivers rotate over the cars (controllers).
// The race setup says so (heatCars: 'lanes', Race Setup > Heats > The cars); Home asks for the car of every car slot (the setting laneCars, by race setup)
// and no car for the drivers; the race gives the driver of a heat the car of the slot (race.js, seated); every heat result row keeps the slot and its car
// (engine/heats.js), and the saved race the cars of the slots (session.laneCars). Pure: no page, no settings store.
// (TypeScript, phase 2) the heats, the race engine, the championship records and the options of the callers are typed when engine.js, race.js and
// championshipui.js are converted: until then these functions take them untyped
const SwapSeatsLib = (function (root: typeof globalThis) {
  // (audit 2026-11) a heat race of its own kind only: an Endurance Race of heats keeps a hidden 'lanes' left from when it was heats (its effective setup
  // says heats too, with ofType 'endurance'), and teams there bring their own car
  const on = (setup: (Partial<SF.RaceSetup> & { ofType?: string }) | null | undefined) =>
    !!setup && setup.sessionType === 'heats' && !setup.ofType && setup.heatCars === 'lanes';

  // the car of every car slot, as saved for a race setup: one id for each lane ('' = none chosen), cleaned of cars that are gone (known: id => whether the car is still there)
  const laneIds = (list: unknown, lanes: number, known?: (id: string) => boolean) =>
    Array.from({ length: Math.max(0, Math.floor(Number(lanes)) || 0) }, (_, l) => {
      const id = Array.isArray(list) && typeof list[l] === 'string' ? list[l] : '';
      return id && (!known || known(id)) ? id : '';
    });

  // what stops a race from starting: a car slot without a car, a car in two slots
  // (audit 2026-11) used: the car slots the heat plan races (a Set), when known: a slot no heat uses needs no car
  const problems = (ids: string[], used: Set<number> | null | undefined) => {
    const out = [];
    const empty = ids.map((id: string, l: number) => (id || (used && !used.has(l)) ? -1 : l)).filter((l: number) => l >= 0);
    if (empty.length)
      out.push(
        `${empty.length === 1 ? 'Car slot' : 'Car slots'} ${empty.map((l: number) => l + 1).join(', ')} ${empty.length === 1 ? 'needs a car' : 'need a car'} (Swap Seats).`
      );
    const picked = ids.filter(Boolean);
    if (picked.length !== new Set(picked).size) out.push('A car is in two car slots. Every car slot needs its own car.');
    return out;
  };

  // the cars of the car slots as the saved race keeps them
  const keep = (laneCars: ({ carId?: string; carName?: string } | null | undefined)[] | null | undefined) =>
    (laneCars || []).map((c: { carId?: string; carName?: string } | null | undefined, lane: number) => ({
      lane,
      carId: (c && c.carId) || '',
      carName: (c && c.carName) || ''
    }));

  // the time every slot's car raced over all heats, with penalties (for Paddock's car journal): carId => ms
  function carTimes(results: SF.HeatResult[] | null | undefined) {
    const by = new Map<string, number>();
    for (const hr of results || [])
      for (const r of hr.rows || []) {
        if (!r.carId) continue;
        const ms = Number.isFinite(r.spentPen) ? r.spentPen : r.total;
        if (Number.isFinite(ms)) by.set(r.carId, (by.get(r.carId) || 0) + ms!);
      }
    return by;
  }

  // how every slot's car did in a saved race: its laps over all heats, its best lap and who drove it. [{ lane, carId, carName, laps, best, by, drivers }]
  function cars(session: SF.Session | null | undefined) {
    if (!session || !Array.isArray(session.laneCars) || !session.laneCars.length) return [];
    const out: SF.SwapSeatsCarRow[] = session.laneCars.map((c: SF.SwapSeatsLaneCar) => ({
        lane: c.lane,
        carId: c.carId,
        carName: c.carName,
        laps: 0,
        best: null,
        by: '',
        drivers: 0
      })),
      seen = out.map(() => new Set<number>());
    for (const hr of session.heatResults || [])
      for (const r of hr.rows || []) {
        const i = out.findIndex((c: SF.SwapSeatsCarRow) => c.lane === r.lane);
        if (i < 0) continue;
        const c = out[i];
        c.laps += Number(r.laps) || 0;
        seen[i].add(r.participant);
        if (Number.isFinite(r.best) && r.best! > 0 && (c.best === null || r.best! < c.best)) {
          c.best = r.best!;
          c.by = r.driverName || '';
        }
      }
    out.forEach((c: SF.SwapSeatsCarRow, i: number) => (c.drivers = seen[i].size));
    return out;
  }

  // the car slots (so the cars) every participant drove: participant => [slots], in slot order
  function driven(session: SF.Session | null | undefined) {
    const by = new Map<number, Set<number>>();
    for (const hr of (session && session.heatResults) || [])
      for (const r of hr.rows || []) {
        if (!Number.isInteger(r.lane)) continue;
        const s = by.get(r.participant) || new Set();
        s.add(r.lane!);
        by.set(r.participant, s);
      }
    return new Map([...by].map(([p, s]) => [p, [...s].sort((a, b) => a - b)]));
  }

  // the cars a participant drove, in words, for the Car column of a saved race: "All 4 cars", "3 of 4 cars (cars 1, 2, 4)"; '' when the race is no Swap Seats race
  function drivenText(session: SF.Session | null | undefined, participant?: unknown) {
    if (!session || !Array.isArray(session.laneCars) || !session.laneCars.length || !Number.isInteger(participant)) return '';
    const mine = driven(session).get(participant as number) || [],
      n = session.laneCars.length;
    if (!mine.length) return '';
    return mine.length === n
      ? `All ${n} cars`
      : `${mine.length} of ${n} ${n === 1 ? 'car' : 'cars'} (${mine.length === 1 ? 'car' : 'cars'} ${mine.map(l => l + 1).join(', ')})`;
  }

  // the cars of the slots of a saved race as a table (esc: makes text safe; time: a lap time as text). '' when the race is no Swap Seats race
  function carsTable(session: SF.Session | null | undefined, esc: (s: string) => string, time: (ms: number) => string) {
    const list = cars(session);
    if (!list.length) return '';
    return (
      '<table class="ss-cars"><thead><tr><th>Slot</th><th>Car</th><th>Laps</th><th>Best lap</th><th>Drivers</th></tr></thead><tbody>' +
      list
        .map(
          (c: SF.SwapSeatsCarRow) =>
            `<tr><td>${c.lane + 1}</td><td>${esc(c.carName || '(no car)')}</td><td>${c.laps}</td><td>${c.best ? esc(time(c.best)) + (c.by ? ' (' + esc(c.by) + ')' : '') : '–'}</td><td>${c.drivers}</td></tr>`
        )
        .join('') +
      '</tbody></table>'
    );
  }

  const api = { on, laneIds, problems, keep, carTimes, cars, driven, drivenText, carsTable };
  root.SwapSeats = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var SwapSeats: typeof SwapSeatsLib;
