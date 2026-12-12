// Qualy Shootout (2.7.1): qualifying in rounds (renderer/heats/shootout.ts), ranked by the fastest lap of all rounds (engine/heats.ts byBest).
const S = require('../renderer/heats/shootout.js');
const EH = require('../renderer/engine/heats.js');
let fails = 0;
const ok = (name: string, cond: boolean) => {
  console.log((cond ? 'ok   ' : 'FAIL ') + name);
  if (!cond) fails++;
};

// ---- the rounds and their minutes ----
ok('the rounds are the minutes of the setting, in order: 5, 5, 3 is three rounds, the last of three minutes', S.rounds({ shootRounds: '5, 5, 3' }).join() === '5,5,3');
ok('...nothing set is the standard 5, 5, 3; an empty list is one round of 5', S.rounds({}).join() === '5,5,3' && S.rounds({ shootRounds: '' }).join() === '5');
ok('...a round without a length takes the one before it, and there are at most 10', S.rounds({ shootRounds: '4, x, 0, 2' }).join() === '4,4,4,2' && S.rounds({ shootRounds: Array(14).fill('3').join(',') }).length === 10);
ok('(phase 6) no lanes to keep or rotate: the API has no rotates or fair any more', S.rotates === undefined && S.fair === undefined);

// ---- the plan: rounds and groups, sized by the cars that race at once ----
{
  const two = S.plan(2, 2, [5, 5, 3]);
  ok('2 drivers, 2 cars at once, 3 rounds: one heat a round, every driver keeps their car slot', two.length === 3 && two.every((h: { p: number; lane: number }[]) => h.map(e => `${e.p}:${e.lane}`).join() === '0:0,1:1'));
  const six = S.plan(6, 2, [5, 5]);
  ok('6 drivers, 2 cars at once: 3 groups a round, every driver once in every round', S.groupsOf(6, 2) === 3 && six.length === 6 && [0, 1].every(r => six.slice(r * 3, r * 3 + 3).flat().map((e: { p: number }) => e.p).sort().join() === '0,1,2,3,4,5'));
  const many = S.plan(20, 39, [5]);
  ok('20 drivers on oXigen (39 cars at once): one group, car slots 0 to 19', S.groupsOf(20, 39) === 1 && many.length === 1 && many[0].map((e: { lane: number }) => e.lane).join() === Array.from({ length: 20 }, (_, i) => i).join());
  const five = S.plan(5, 4, [3, 3, 3, 3]);
  ok('5 drivers, 4 cars at once: 2 groups (3 and 2), no car slot twice in a heat', S.groupsOf(5, 4) === 2 && five.every((h: { lane: number }[]) => new Set(h.map(e => e.lane)).size === h.length));
  ok('the round of a heat: heats 0-2 are round 1 with 3 groups, heat 3 round 2', S.roundOf(0, 3) === 0 && S.roundOf(2, 3) === 0 && S.roundOf(3, 3) === 1);
}

// ---- in words ----
ok('the rounds in words: 3 rounds · 13 min', S.words([5, 5, 3]).short === '3 rounds · 13 min');

// ---- the setup as the race screen races it ----
{
  const e = S.effective({ sessionType: 'shootout', shootRounds: '5, 5, 3', shootLanes: 'rotate', shootBreak: 90, shootBreakAuto: 'yes', finals: 'a', heatCars: 'lanes' });
  ok('a Qualy Shootout is raced as heats limited by time, with ofType shootout and its rounds (an old shootLanes is not read)', e.sessionType === 'heats' && e.ofType === 'shootout' && e.heatBy === 'time' && e.duration === 5 && JSON.stringify(e.shootout) === JSON.stringify({ minutes: [5, 5, 3] }));
  ok('...its break, and no finals or Swap Seats left from a heat setup', e.breakSeconds === 90 && e.breakAuto === 'yes' && e.finals === 'none' && e.heatCars === 'own');
  ok('...any other setup is given back as it is', S.effective({ sessionType: 'race', laps: 10 }).sessionType === 'race');
}

// ---- the result: the fastest lap of all rounds ----
{
  const people = [{ driverName: 'James' }, { driverName: 'Mila' }, { driverName: 'Sven' }];
  const H = EH.createHeatRace({ participants: people, schedule: S.plan(3, 3, [5, 5, 3]), lanes: 3, byBest: true, rounds: { groups: 1 }, resultBy: 'laps' });
  const round = (bests: (number | null)[], laps: number[]) => ({
    standings: () =>
      bests
        .map((b, p) => ({ car: { participant: p, best: b, laps: Array(laps[p]).fill(0), total: 60000 }, pos: 0 }))
        .map((x, i) => ({ ...x, pos: i + 1 }))
  });
  H.record(round([5941, 5988, 6100], [12, 10, 15]));
  H.record(round([6004, 5912, 6050], [12, 11, 15]));
  H.record(round([5957, 5930, null], [8, 8, 0]));
  const o = H.overall();
  ok('the rounds are named Round 1, Round 2 ...', H.raceName(0) === 'Round 1' && H.raceName(2) === 'Round 3');
  ok('the fastest lap of all rounds ranks: Mila 5.912 (round 2) before James 5.941, more laps do not count', o.map((x: { driverName: string }) => x.driverName).join() === 'Mila,James,Sven' && o[0].best === 5912 && o[0].score === 5912);
  const tie = EH.createHeatRace({ participants: people.slice(0, 2), schedule: S.plan(2, 2, [5, 5]), lanes: 2, byBest: true, rounds: { groups: 1 } });
  tie.record(round([5900, 5900], [5, 5]));
  tie.record(round([6100, 6000], [5, 5]));
  ok('a tie on the fastest lap: the second-best round decides', tie.overall()[0].driverName === 'Mila');
  const g = EH.createHeatRace({ participants: people, schedule: S.plan(3, 2, [5, 5]), lanes: 2, byBest: true, rounds: { groups: 2 } });
  ok('with groups the heats are "Round 1, group 1", "Round 1, group 2", "Round 2, group 1"', g.raceName(0) === 'Round 1, group 1' && g.raceName(1) === 'Round 1, group 2' && g.raceName(2) === 'Round 2, group 1');
}

console.log(fails ? fails + ' FAILED' : 'shootout: all PASSED');
process.exit(fails ? 1 : 0);
