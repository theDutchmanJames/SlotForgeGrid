'use strict';
// SlotForge Digital, the qualifying grid on Home (docs/previews/qualifying-grid.html, option A): the starting grid from the latest qualifying
// on this track (P1 in front, the cars that did not qualify at the back), or as entered; the strip of Home, the P badges, the big read-only grid
// of the second screen, and the announcer's "On the grid" line-up before the start. Display only: the race has no grid.
/** a place of the grid, as QualGrid.order makes it (renderer/qualgrid.ts) */
interface GridSlot {
  pos: number;
  slot: number;
  driverId: string;
  name: string;
  best: number | null;
  qualified: boolean;
}
const test = require('node:test'),
  assert = require('node:assert/strict');
const G = require('../renderer/qualgrid.js'),
  A = require('../renderer/announcer.js'),
  S = require('../renderer/sound.js'),
  { createRace } = require('../renderer/engine.js');

// the club night of the preview: six cars entered in this order, the qualifying won by Lotte
const entrants = [
  { slot: 0, driverId: 'jeroen', name: 'Jeroen Bakker' },
  { slot: 1, driverId: 'sanne', name: 'Sanne de Vries' },
  { slot: 2, driverId: 'pieter', name: 'Pieter Jansen' },
  { slot: 3, driverId: 'lotte', name: 'Lotte Visser' },
  { slot: 4, driverId: 'bram', name: 'Bram Mulder' },
  { slot: 5, driverId: 'eva', name: 'Eva de Boer' }
];
const standings = [
  { driverId: 'lotte', best: 7844 },
  { driverId: 'pieter', best: 7876 },
  { driverId: 'sanne', best: 7901 },
  { driverId: 'jeroen', best: 7932 },
  { driverId: 'ghost', best: 7950 }, // (a qualifier who is not in this race)
  { driverId: 'bram', best: null }
];

test('the grid from qualifying: the order of the result, pole first, the cars that did not qualify at the back as entered', () => {
  const g = G.order(entrants, standings, 'qual');
  assert.deepEqual(
    g.map((x: GridSlot) => [x.pos, x.driverId, x.slot]),
    [
      [1, 'lotte', 3],
      [2, 'pieter', 2],
      [3, 'sanne', 1],
      [4, 'jeroen', 0],
      [5, 'bram', 4],
      [6, 'eva', 5]
    ]
  );
  assert.deepEqual(
    g.map((x: GridSlot) => [x.best, x.qualified]),
    [
      [7844, true],
      [7876, true],
      [7901, true],
      [7932, true],
      [null, true],
      [null, false]
    ]
  );
  assert.deepEqual(
    G.order(entrants, standings, 'entered').map((x: GridSlot) => x.driverId),
    ['jeroen', 'sanne', 'pieter', 'lotte', 'bram', 'eva'],
    'As entered: the order of the rows'
  );
  assert.deepEqual(
    G.order([{ slot: 0, driverId: '' }, ...entrants.slice(0, 2)], standings, 'qual').map((x: GridSlot) => x.slot),
    [1, 0],
    'an empty row is not on the grid'
  );
  assert.deepEqual(
    G.order(entrants.slice(0, 2), null, 'qual').map((x: GridSlot) => x.pos),
    [1, 2],
    'no result: as entered'
  );
  const twenty = Array.from({ length: 20 }, (_, i) => ({ slot: i, driverId: 'd' + i })),
    res = Array.from({ length: 20 }, (_, i) => ({ driverId: 'd' + (19 - i), best: 8000 + i }));
  assert.deepEqual(
    G.order(twenty, res, 'qual')
      .slice(0, 3)
      .map((x: GridSlot) => x.slot),
    [19, 18, 17],
    'works for 20 cars'
  );
});

test('the strip of Home, the badges and the big grid of the second screen', () => {
  const grid = G.order(entrants, standings, 'qual'),
    roundel = (slot: number) => `<i data-car="${slot + 1}"></i>`;
  const strip = G.stripHtml({ grid, from: 'qual', when: 'Thu 3 Dec', track: 'Garage track', roundel });
  assert.match(strip, /<b>Starting grid<\/b><small>From Qualifying · Thu 3 Dec · Garage track<\/small>/);
  assert.match(
    strip,
    /data-grid-from="qual" aria-pressed="true">From qualifying<\/button><button type="button" class="btn" data-grid-from="entered" aria-pressed="false">As entered/
  );
  assert.match(
    strip,
    /<div class="qg-slot p1" data-grid-pos="1"><span class="p">P1<\/span><i data-car="4"><\/i><div class="qg-w"><b>Lotte Visser<\/b><small>7\.844<\/small>/
  );
  assert.match(strip, /<b>Eva de Boer<\/b><small>did not qualify<\/small>/);
  assert.match(
    strip,
    /Line the cars up behind the start line in this order: pole in front\. The race still starts all cars at the lights\./
  );
  assert.match(strip, /id="clearqual">Clear qualifying result<\/button>/);
  assert.match(G.stripHtml({ grid: [], from: 'qual', when: '', track: '', roundel }), /Choose the drivers below/);
  assert.match(G.stripHtml({ grid, from: 'entered', when: '', track: '', roundel }), /<small>As entered<\/small>/);
  assert.equal(G.badge(1), '<span class="gridpos p1" title="Grid position">P1</span>');
  assert.equal(G.badge(4), '<span class="gridpos" title="Grid position">P4</span>');
  const big = G.bigHtml({ grid, race: 'Next race · Club night', when: 'Thursday 3 December', from: 'qual', roundel });
  assert.match(big, /<div class="k">Next race · Club night<\/div><h3>Starting grid<\/h3>/);
  assert.match(big, /From the qualifying of Thursday 3 December · pole: Lotte Visser, 7\.844/);
  assert(!big.includes('data-grid-from') && !big.includes('clearqual'), 'read-only');
});

test('the announcer reads the grid before the start of a race (not of heats), in grid order with the controllers', () => {
  const set = S.defaultSet('Grid');
  set.calls.lineup.on = true;
  const an = A.create({ ...set }),
    eng = createRace({
      type: 'race',
      laps: 10,
      entries: entrants.slice(0, 3).map(e => ({ lane: e.slot, driverId: e.driverId, driverName: e.name, address: e.slot + 1 }))
    });
  const lineup = [
    { lane: 2, controller: 3, name: 'Pieter Jansen' },
    { lane: 1, controller: 2, name: 'Sanne de Vries' },
    { lane: 0, controller: 1, name: 'Jeroen Bakker' }
  ];
  const said = an.observe(eng, { phase: 'ready', now: 0, lineup }).filter((e: { call: string }) => e.call === 'lineup');
  assert.equal(said.length, 1);
  assert.equal(said[0].vars.lineup, 'Pieter Jansen on controller 3, Sanne de Vries on controller 2 and Jeroen Bakker on controller 1');
  assert.equal(an.observe(eng, { phase: 'ready', now: 10, lineup }).filter((e: { call: string }) => e.call === 'lineup').length, 0, 'once');
  const an2 = A.create({ ...set });
  assert.equal(
    an2.observe(eng, { phase: 'ready', now: 0 }).filter((e: { call: string }) => e.call === 'lineup').length,
    0,
    'no grid: nothing'
  );
});
