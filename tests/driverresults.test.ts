'use strict';
// The results per driver in a team (renderer/driverresults.ts), a swap put on another lap in the review (endurance.ts moveSwap, engine.ts), and
// the average and the off-tracks of the driver at the wheel on Race Control.
(globalThis as { esc?: unknown }).esc = (s: unknown) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;');
const test = require('node:test'),
  assert = require('node:assert/strict');
const D = require('../renderer/driverresults.js'),
  En = require('../renderer/endurance.js'),
  RE = require('../renderer/engine.js'),
  IL = require('../renderer/incidentledger.js'),
  Review = require('../renderer/review.js'),
  Report = require('../renderer/report.js');

const lap = (n: number, driverId: string, time: number, o: object = {}) => ({
  sessionId: 'S',
  teamId: 'T1',
  driverId,
  lapNumber: n,
  lane: 12,
  time,
  ...o
});
const stint = (driverId: string, laps: number, ms: number, from: number, o: object = {}) => ({
  driverId,
  driverName: driverId.toUpperCase(),
  laps,
  ms,
  from,
  to: from + ms,
  by: 'button',
  ...o
});
const session = (o: object = {}) => ({
  id: 'S',
  setupName: 'Six hours',
  sessionType: 'endurance',
  offTracks: true,
  standings: [
    {
      pos: 1,
      asTeam: true,
      driverId: '',
      driverName: 'Red <Bulls>',
      teamId: 'T1',
      teamName: 'Red <Bulls>',
      laps: 8,
      swaps: 2,
      best: 4000,
      stints: [stint('a', 3, 15000, 0), stint('b', 3, 20000, 15000), stint('a', 2, 9000, 35000)]
    }
  ],
  ...o
});
const LAPS = [
  lap(1, 'a', 6000),
  lap(2, 'a', 4000),
  lap(3, 'a', 5000, { offs: 2 }),
  lap(4, 'b', 9000, { pit: true }),
  lap(5, 'b', 5500),
  lap(6, 'b', 5500, { yellow: true, offs: 1 }),
  lap(7, 'a', 4400),
  lap(8, 'a', 3000, { invalid: true })
];

test('the numbers per driver: the average leaves out the first lap, the pit lane, a flag and an invalid lap', () => {
  const [t] = D.teamsOf(session(), LAPS),
    [a, b] = t.drivers;
  assert.deepEqual([a.name, a.ms, a.stints.length, a.laps.length, a.best, a.offs], ['A', 24000, 2, 5, 4000, 2]);
  assert.equal(Math.round(a.avg), Math.round((4000 + 5000 + 4400) / 3));
  assert.deepEqual([b.avg, b.best, b.offs, b.laps.length], [5500, 5500, 1, 3]);
  assert.equal(a.share + b.share, 1);
  assert.deepEqual(
    t.stints.map((s: { laps: { lapNumber: number }[] }) => s.laps.map(l => l.lapNumber)),
    [
      [1, 2, 3],
      [4, 5, 6],
      [7, 8]
    ]
  );
  assert.equal(t.slot, 11, 'car 12');
});

test('a lap that was taken out keeps the others with their own driver and stint', () => {
  const [t] = D.teamsOf(
    session(),
    LAPS.filter(l => l.lapNumber !== 2)
  );
  assert.deepEqual(
    t.stints.map((s: { laps: unknown[] }) => s.laps.length),
    [2, 3, 2]
  );
  assert.equal(t.drivers[0].best, 4400);
});

test('heats: the stints of each heat count from its own first lap; a team without swaps has one stint for a driver in a heat', () => {
  const s = session({
      standings: [
        {
          pos: 1,
          asTeam: true,
          teamId: 'T1',
          teamName: 'Red',
          stints: [stint('a', 2, 9000, 0, { heat: 1 }), stint('b', 1, 5000, 0, { heat: 2 })]
        }
      ]
    }),
    laps = [lap(1, 'a', 5000, { heat: 1 }), lap(2, 'a', 4000, { heat: 1 }), lap(1, 'b', 5000, { heat: 2 })];
  assert.deepEqual(
    D.teamsOf(s, laps)[0].stints.map((q: { laps: unknown[] }) => q.laps.length),
    [2, 1]
  );
  const plain = session({
      standings: [
        {
          pos: 1,
          asTeam: true,
          teamId: 'T1',
          teamName: 'Red',
          drivers: [
            { driverId: 'a', driverName: 'Anna' },
            { driverId: 'b', driverName: 'Ben' }
          ]
        }
      ]
    }),
    [t] = D.teamsOf(plain, laps);
  assert.deepEqual(
    t.drivers.map((d: { name: string; ms: number }) => [d.name, d.ms]),
    [
      ['Anna', 9000],
      ['Ben', 5000]
    ]
  );
  assert.match(D.blockHtml(plain, laps), /Heat 2/);
});

test('no teams, no part; no reports of off-tracks, no column', () => {
  assert.equal(D.blockHtml({ id: 'x', standings: [{ driverId: 'a', driverName: 'A' }] }, LAPS), '');
  assert.match(D.blockHtml(session(), LAPS), /Off-tracks/);
  assert.doesNotMatch(D.blockHtml(session({ offTracks: undefined }), LAPS), /[Oo]ff-track/);
});

test('the page: names are escaped, a driver opens and closes, all drivers are sorted by average', () => {
  const s = session();
  assert.match(D.blockHtml(s, LAPS), /Red &lt;Bulls&gt;/);
  assert.doesNotMatch(D.blockHtml(s, LAPS), /<Bulls>|dr-detail/);
  assert.equal(D.click('S', { dataset: { drOpen: '0:b' } }), true);
  assert.match(D.blockHtml(s, LAPS), /dr-detail[\s\S]*from lap 4[\s\S]*All 3 laps/);
  D.click('S', { dataset: { drOpen: '0:b' } });
  assert.doesNotMatch(D.blockHtml(s, LAPS), /dr-detail/);
  D.click('S', { dataset: { drView: 'all' } });
  const h = D.blockHtml(s, LAPS);
  assert.ok(h.indexOf('>A</button>') < h.indexOf('>B</button>'));
  assert.equal(D.click('S', { dataset: {} }), false);
});

test('the PDF: the teams with the results, and a page for every driver only when it is chosen', () => {
  const html = (options: object) => Report.sessionHtml({ session: session(), laps: LAPS, options });
  const all = html({ results: true, drivers: true });
  assert.match(all, /<h2>Results per driver<\/h2>/);
  assert.equal((all.match(/class="page2 dr-page"/g) || []).length, 2);
  assert.equal((html({ results: true, drivers: false }).match(/class="page2 dr-page"/g) || []).length, 0);
  assert.doesNotMatch(all, /<Bulls>/);
});

// ---- the swap that was pressed late ----
const roster = [
  { id: 'a', name: 'Alex' },
  { id: 'b', name: 'Bea' }
];
const race = (setup: object, cfg: object = {}) => {
  const R = RE.createRace({
    type: 'race',
    laps: 10,
    minLap: 800,
    endurance: En.clean({ sessionType: 'endurance', swapEvery: 1, ...setup }),
    penalty: RE.penaltyConfig({ everyPoints: 50, everySeconds: 5 }),
    entries: [{ lane: 0, driverId: 'a', driverName: 'Alex', carId: 'c', teamId: 'T1', teamName: 'Red', roster }],
    ...cfg
  });
  R.start(0);
  for (let n = 1; n <= 10; n++) {
    R.cross(0, n * 10000);
    if (n === 7) R.swap(0, 72000);
  }
  return R;
};
const sig = (R: SF.Race) => JSON.stringify([R.cars[0].en!.stints, R.cars[0].en!.tot, R.cars[0].points]);

test('the review moves a swap: the laps, the time and the totals go to the right driver, and undo puts everything back', () => {
  const R = race({}),
    c = R.cars[0],
    log: { text: string }[] = [],
    before = sig(R);
  assert.equal(R.status, 'finished');
  assert.deepEqual([c.en.stints[1].l0, c.en.stints[1].ms0], [7, 72000]);
  assert.ok(Review.record(R, { op: 'swapmove', car: 0, k: 1, lap: 4 }, log));
  assert.deepEqual([c.en.stints[0].l1, c.en.stints[1].l0, c.en.stints[1].ms0], [4, 4, 42000]);
  assert.equal(En.driverAtLap(c.en, 4), 'b');
  assert.equal(En.driverAtLap(c.en, 3), 'a');
  assert.equal(c.en.tot.a.ms + c.en.tot.b.ms, c.total);
  assert.deepEqual([c.en.tot.a.laps, c.en.tot.b.laps], [4, 6]);
  assert.match(log[0].text, /Bea drove from lap 5 \(was 8\)/);
  assert.ok(Review.undo(R, log));
  assert.equal(sig(R), before);
});

test('a swap stays between its neighbours, and moves only in the final check', () => {
  const R = race({});
  for (const lapNo of [0, 10, 7, 2.5, -1]) assert.equal(R.moveSwap(0, 1, lapNo), false, String(lapNo));
  assert.equal(R.moveSwap(0, 2, 3), false, 'there is one swap');
  assert.equal(R.moveSwap(0, 0, 3), false);
  assert.ok(R.moveSwap(0, 1, 9) && R.moveSwap(0, 1, 1));
  R.status = 'running';
  assert.equal(R.moveSwap(0, 1, 5), false);
});

test('the shortest total is looked at again: points come back, or are given, and undo turns it round', () => {
  const R = race({ totalMin: 0.6, minPenalty: 3 }),
    c = R.cars[0],
    log: { text: string }[] = [];
  assert.equal(c.points, 3, 'Bea drove 28 s of 36');
  Review.record(R, { op: 'swapmove', car: 0, k: 1, lap: 5 }, log);
  assert.equal(c.points, 0, 'Alex 52 s, Bea 48 s');
  Review.record(R, { op: 'swapmove', car: 0, k: 1, lap: 2 }, log);
  assert.equal(c.points, 3, 'now Alex is short');
  Review.undo(R, log);
  Review.undo(R, log);
  assert.equal(c.points, 3);
  assert.equal(c.en.stints[1].l0, 7);
});

test('the final check offers it for a team that swapped', () => {
  const html = (R: SF.Race) => {
    Review.reset();
    Review.ui.open.add(0);
    return Review.finishHtml(R, {});
  };
  assert.match(html(race({})), /min="2" max="10"[^>]*value="8"/);
  assert.match(html(race({})), /data-rv="swapmove" data-car="0" data-k="1"/);
});

test('a lap under a flag is known, moves up when a lap is removed, and an estimated off-track does not count as one', () => {
  const c = { laps: [1, 1, 1], ledger: undefined } as unknown as SF.Car;
  IL.lapClosed(c, 1, { flag: true });
  assert.equal(IL.underFlag(c, 1), true);
  assert.equal(IL.underFlag(c, 0), false);
  IL.removeLap(c, 0);
  assert.equal(IL.underFlag(c, 0), true);
  c.ledger!.e.push(
    { k: 'deslot', at: 1, lap: 0, src: 'estimate' } as SF.LedgerEntry,
    { k: 'deslot', at: 2, lap: 0, src: 'device', ms: 3 } as SF.LedgerEntry
  );
  assert.equal(IL.offsOfLap(c, 0), 1);
});

test('Race Control: the average and the off-tracks of the driver at the wheel, and who still has to drive', () => {
  const R = RE.createRace({
    type: 'race',
    laps: 50,
    minLap: 800,
    deviceDeslots: true,
    endurance: En.clean({ sessionType: 'endurance', swapEvery: 30, totalMin: 1 }),
    entries: [{ lane: 0, driverId: 'a', driverName: 'Alex', carId: 'c', teamId: 'T1', teamName: 'Red', roster }]
  });
  R.start(0);
  R.cross(0, 15000);
  R.cross(0, 25000);
  R.cross(0, 37000);
  R.tick(37500);
  const v = () => En.view(R, [0], 40000, 'running').rows[0];
  assert.equal(v().avg, 11000, 'without the first lap');
  assert.equal(v().offs, 0);
  assert.deepEqual(
    v().todo.map((x: { name: string; text: string }) => `${x.name} ${x.text}`),
    ['Alex 0:20', 'Bea 1:00']
  );
  R.swap(0, 40000);
  R.tick(40100);
  assert.equal(v().avg, null, 'the driver who stepped in starts again');
});

test('a car its points put out comes back when the points go, and undo restores a wrong correction exactly', () => {
  const o = { totalMin: 0.6, minPenalty: 3 },
    penalty = RE.penaltyConfig({ everyPoints: 50, everySeconds: 5, dqPoints: 3 }),
    log: { text: string }[] = [];
  const R = race(o, { penalty: { ...penalty, dq: 3 } }),
    c = R.cars[0];
  assert.deepEqual([c.points, c.dq], [3, true]);
  assert.ok(R.moveSwap(0, 1, 5));
  assert.deepEqual([c.points, c.dq, c.retired], [0, false, false], 'out only for the points');
  const before = JSON.stringify([c.points, c.dq, c.done, c.retired, c.pending]);
  Review.record(R, { op: 'swapmove', car: 0, k: 1, lap: 2 }, log);
  assert.deepEqual([c.points, c.dq], [3, true]);
  Review.undo(R, log);
  assert.equal(JSON.stringify([c.points, c.dq, c.done, c.retired, c.pending]), before);
});

test('points the Race Director cleared stay cleared, and Restore gives back only what still holds', () => {
  const R = race({ totalMin: 0.6, minPenalty: 3 }),
    c = R.cars[0],
    log: { text: string }[] = [];
  R.nullify(0);
  Review.record(R, { op: 'swapmove', car: 0, k: 1, lap: 5 }, log);
  assert.deepEqual([c.points, c.undoPoints], [0, 0]);
  Review.undo(R, log);
  assert.deepEqual([c.points, c.undoPoints], [0, 3], 'undo gives no points');
  R.moveSwap(0, 1, 5);
  assert.equal(R.restorePoints(0), false, 'nobody is short any more');
});

test('a swap pressed late: its penalty and the laps that did not count come back when it is put right', () => {
  const make = (type: object) => {
    const R = RE.createRace({
      minLap: 800,
      endurance: En.clean({ sessionType: 'endurance', swapEvery: 0.5, swapGrace: 5, swapLate: 'stop', swapPenalty: 2, swapRepeat: 0 }),
      penalty: RE.penaltyConfig({ everyPoints: 50, everySeconds: 5 }),
      entries: [{ lane: 0, driverId: 'a', driverName: 'Alex', carId: 'c', teamId: 'T1', teamName: 'Red', roster }],
      ...type
    });
    R.start(0);
    for (let n = 1; n <= 6; n++) {
      R.tick(n * 10000 - 1);
      R.cross(0, n * 10000);
      if (n === 5) R.swap(0, 50500);
    }
    R.tick(60001);
    if (R.status !== 'finished') R.stop(60001);
    return R;
  };
  const R = make({ type: 'timed', duration: 1 }),
    c = R.cars[0],
    log: { text: string }[] = [],
    late = () => [c.points, c.swapLost];
  const was = late();
  assert.ok(was[0]! > 0 && was[1]! > 0, 'late: ' + was);
  Review.record(R, { op: 'swapmove', car: 0, k: 1, lap: 3 }, log);
  assert.deepEqual(late(), [0, 0]);
  Review.undo(R, log);
  assert.deepEqual(late(), was);
});

test('a lap that touched the pit lane without a stop, and a lap that was not clean, leave the average and the best lap alone', () => {
  const c = { laps: [10, 10], ledger: undefined } as unknown as SF.Car;
  IL.pit(c, true, 25);
  IL.lapClosed(c, 2, { from: 20 }); // (in the pit lane as the lap closes)
  c.laps.push(15);
  IL.pit(c, false, 40);
  IL.lapClosed(c, 3, { from: 35 }); // (and out of it in the next)
  c.laps.push(29);
  IL.lapClosed(c, 4, { from: 64 });
  assert.deepEqual(
    [1, 2, 3, 4].map(k => IL.inPitLane(c, k)),
    [false, true, true, false]
  );
  const t = D.teamsOf(session({ standings: [{ asTeam: true, teamId: 'T1', teamName: 'Red', stints: [stint('a', 4, 40000, 0)] }] }), [
    lap(1, 'a', 9000),
    lap(2, 'a', 10000),
    lap(3, 'a', 15000, { pitLane: true, notClean: true }),
    lap(4, 'a', 4000, { yellow: true, offs: 1, notClean: true })
  ])[0];
  assert.deepEqual([t.drivers[0].avg, t.drivers[0].best], [10000, 9000]);
});

test('the off-track of a lap taken out of the race does not go to the next lap', () => {
  const c = { laps: [1, 1, 1], ledger: undefined } as unknown as SF.Car;
  IL.lapClosed(c, 0);
  c.ledger = c.ledger || ({ e: [], x: [] } as unknown as SF.CarLedger);
  c.ledger!.e.push({ k: 'deslot', at: 2, lap: 1, src: 'device', ms: 3 } as SF.LedgerEntry);
  IL.removeLap(c, 1);
  assert.equal(IL.offsOfLap(c, 1), 0);
  assert.equal(IL.deslotsSince(c).length, 1, 'the car did leave the track');
});

// ---- five faults in corrections (found by SlotForge Timing, 2026-12-27) ----
test('a lap taken out of the race first: a moved swap still lands on the race clock, and the laps that did not count follow', () => {
  const R = race({ totalMin: 0.6, minPenalty: 3 }),
    c = R.cars[0];
  R.moveSwap(0, 1, 5); // (nobody is short)
  R.moveSwap(0, 1, 7);
  assert.equal(c.points, 3, 'Bea is short');
  R.removeLap(0, 5, true);
  assert.deepEqual([c.en.stints[1].l0, c.en.stints[1].ms0], [6, 72000], 'the swap keeps its time');
  R.moveSwap(0, 1, 3);
  assert.equal(c.en.stints[1].ms0, 32000);
  assert.equal(R.events.filter((e: SF.RaceEvent) => e.type === 'swapshort' && !e.undone).at(-1)!.driver, 'a');
  // the last lap of the driver who left is taken out: it was driven before the swap
  const Q = race({});
  Q.removeLap(0, 6, true);
  Q.moveSwap(0, 1, 4);
  assert.equal(Q.cars[0].en.stints[1].ms0, 42000);
  // the first lap of the driver who stepped in: after it
  const Z = race({});
  Z.removeLap(0, 7, true);
  Z.moveSwap(0, 1, 4);
  assert.equal(Z.cars[0].en.stints[1].ms0, 42000);
});

test('a removed lap that did not count is not taken off twice', () => {
  const R = race({}),
    c = R.cars[0];
  c.swapLaps = [4, 5];
  c.swapLost = 2;
  R.removeLap(0, 0, true);
  assert.deepEqual([c.swapLaps, c.swapLost], [[3, 4], 2]);
  R.removeLap(0, 3, true);
  assert.deepEqual([c.swapLaps, c.swapLost], [[3], 1]);
});

test('a reinstated car stays in when points come back, and undoing Reinstate keeps why it was out', () => {
  const penalty = { ...RE.penaltyConfig({ everyPoints: 50, everySeconds: 5 }), dq: 3 },
    R = race({ totalMin: 0.6, minPenalty: 3 }, { penalty }),
    c = R.cars[0],
    log: { text: string }[] = [];
  assert.deepEqual([c.dq, c.dqPoints], [true, true]);
  Review.record(R, { op: 'undq', car: 0 }, log);
  assert.equal(c.dq, false);
  R.addPoints(0, 5, 100000, 'x', true);
  assert.deepEqual([c.points, c.dq], [8, false], 'a correction does not overrule the Race Director');
  R.addPoints(0, -5, 100000);
  assert.deepEqual([c.points, c.dq], [3, false], 'points taken back never put a car out');
  Review.undo(R, log);
  assert.deepEqual([c.dq, c.dqPoints], [true, true]);
  R.moveSwap(0, 1, 5);
  assert.deepEqual([c.points, c.dq], [0, false]);
});

test('a swap made in a pause shows no average of the driver who left', () => {
  const R = RE.createRace({
    type: 'race',
    laps: 50,
    minLap: 800,
    endurance: En.clean({ sessionType: 'endurance', swapEvery: 30 }),
    entries: [{ lane: 0, driverId: 'a', driverName: 'Alex', carId: 'c', teamId: 'T1', teamName: 'Red', roster }]
  });
  R.start(0);
  [10000, 21000, 32000].forEach(t => R.cross(0, t));
  R.pause(33000);
  assert.equal(R.cars[0].en.fig.avg, 11000);
  R.swap(0, 34000);
  assert.equal(R.cars[0].en.fig.avg, null);
});
