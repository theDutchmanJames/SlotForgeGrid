// Qualy Shootout (2.7.1): qualifying in rounds. Every round is a timed qualifying with a length of its own (Race Setup > Rounds: "5, 5, 3" is three rounds,
// the last one of three minutes), with a break between the rounds as between heats. Each driver's fastest lap of all rounds counts; the result is saved as a
// qualifying, so pole, the championships, the heat seeding and the records treat it as any qualifying.
// The race screen races it as heats (effective() gives a heat setup with ofType 'shootout'): a round is one heat for every group of drivers (more drivers
// than cars that race at once: a round has several groups). (SlotForge Digital, phase 6) A digital car changes lanes, so there is no lane to keep or
// rotate (the old setting shootLanes is not read): a driver keeps their car slot, the place in their group, in every round. Pure: no page, no store.
const ShootoutLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const MAX_ROUNDS = 10;
  // the minutes of every round, from the setting ("5, 5, 3"); a round without a length takes the one before it (5 for the first)
  function rounds(setup: { shootRounds?: unknown } | null | undefined) {
    const raw = String(setup && setup.shootRounds !== undefined && setup.shootRounds !== null ? setup.shootRounds : '5, 5, 3')
      .split(/[\s;,]+/)
      .filter(Boolean)
      .slice(0, MAX_ROUNDS);
    const out: number[] = [];
    for (const t of raw.length ? raw : ['5']) {
      const n = Number(String(t).replace(',', '.'));
      out.push(Number.isFinite(n) && n > 0 ? Math.min(600, n) : out.length ? out[out.length - 1] : 5);
    }
    return out;
  }
  // how many heats a round has: one for every group of at most `cars` drivers (the cars that race at once, Cars.gridOf)
  const groupsOf = (count: number, cars: number) => Math.max(1, Math.ceil(Math.max(1, count) / Math.max(1, cars)));
  // the heats of the shootout: round after round, every round a heat for every group. Driver p is in group p % groups (groups as even as they can be);
  // the j-th driver of a group has car slot j in every round. -> [[{ p, lane: car slot }]]
  function plan(count: number, cars: number, minutes: number[]) {
    const n = Math.max(1, Math.floor(count) || 1),
      g = groupsOf(n, Math.max(1, Math.floor(cars) || 1));
    const groups = Array.from({ length: g }, (_, k) => Array.from({ length: n }, (_, p) => p).filter(p => p % g === k));
    const out: { p: number; lane: number }[][] = [];
    minutes.forEach(() => groups.forEach(members => out.push(members.map((p, j) => ({ p, lane: j })))));
    return out;
  }
  // the round (0-based) of a heat, and whether it is the last round
  const roundOf = (heatIdx: number, groups: number) => Math.floor(Math.max(0, heatIdx) / Math.max(1, groups));
  // the setup as the race screen races it: heats limited by time, no finals or Swap Seats; the shootout itself in setup.shootout
  function effective(setup: any) {
    // any: a race setup, given back as the race screen works with it
    if (!setup || setup.sessionType !== 'shootout') return setup;
    const minutes = rounds(setup),
      br = Math.max(0, Math.floor(Number(setup.shootBreak)) || 0);
    return {
      ...setup,
      sessionType: 'heats',
      ofType: 'shootout',
      heatBy: 'time',
      duration: minutes[0],
      breakSeconds: br,
      breakAuto: setup.shootBreakAuto === 'yes' ? 'yes' : 'no',
      finals: 'none',
      heatCars: 'own',
      participants: 'drivers',
      resultBy: 'laps',
      resultByTime: 'laps',
      countBy: 'total',
      dropWorst: 'no',
      tieBreak: 'bestlap',
      shootout: { minutes }
    };
  }
  // a tie on the best lap: the second-best round decides, then the third ...
  const roundBests = (rows: { best?: number | null; dq?: boolean }[]) =>
    rows
      .filter(r => !r.dq && Number.isFinite(r.best))
      .map(r => r.best as number)
      .sort((a, b) => a - b);
  // the plan in words for the setup form and Home: "3 rounds · 13 min"
  function words(minutes: number[]) {
    const n = minutes.length,
      total = minutes.reduce((t, m) => t + m, 0);
    return { short: `${n} ${n === 1 ? 'round' : 'rounds'} · ${Math.round(total * 10) / 10} min` };
  }
  const api = { MAX_ROUNDS, rounds, groupsOf, plan, roundOf, effective, roundBests, words };
  root.Shootout = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var Shootout: typeof ShootoutLib;
