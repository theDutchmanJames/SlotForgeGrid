// Heat plans (0.92.0): the plan that Home shows before the race (heats.js), and what it means for every driver.
const H = require('../renderer/heats.js');
const E = require('../renderer/engine.js');
let fails = 0;
const ok = (name: string, cond: boolean) => { console.log((cond ? 'ok   ' : 'FAIL ') + name); if (!cond) fails++; };
/** What a plan means for one participant (H.stats per[p]). */
interface HeatPlanDriverStats { heats: number; lanes: number[]; meets: number }

// ---- the shuffle that can be played again ----
{ const draw = (seed?: string | number, n = 6) => { const r: () => number = H.makeRng(seed); return Array.from<unknown, number>({ length: n }, r); };
  ok('the same seed gives the same numbers, another seed other numbers', JSON.stringify(draw(7)) === JSON.stringify(draw(7)) && JSON.stringify(draw(7)) !== JSON.stringify(draw(8)));
  ok('every number is at least 0 and under 1, and they are not all alike', draw(123, 500).every((x: number) => x >= 0 && x < 1) && new Set<number>(draw(123, 500)).size > 490);
  ok('a seed that is no number (or 0) still works', draw('x').length === 6 && draw(undefined).every((x: number) => x >= 0 && x < 1) && draw(0).every((x: number) => x >= 0 && x < 1));
  const seeds = new Set(Array.from({ length: 30 }, () => H.newSeed()));
  ok('a new seed is a whole number from 1, and they differ', seeds.size > 25 && [...seeds].every(s => Number.isInteger(s) && s >= 1 && s <= 4294967295));
}

// ---- the heat settings of a setup ----
{ const o = H.optionsOf;
  ok('a setup with nothing set gets the standards: I choose, 3 heats, 10 laps', JSON.stringify(o({})) === JSON.stringify({ plan: 'manual', heats: 3, each: 3, even: false, seeding: 'random', by: 'laps', laps: 10, distance: 0, minutes: 0 }) && o(undefined).plan === 'manual' && o(null).heats === 3);
  ok('round robin, a time limit and numbers are taken over (a number that is no number, or too small, is mended)', o({ heatPlan: 'roundrobin', heatBy: 'time', duration: 4, heats: '5', laps: 7 }).plan === 'roundrobin' && o({ heatBy: 'time', duration: '4.5' }).minutes === 4.5 && o({ heats: '5' }).heats === 5 && o({ heats: 0 }).heats === 1 && o({ heats: 'x' }).heats === 3 && o({ laps: -3 }).laps === 1 && o({ heatPlan: 'weird' }).plan === 'manual' && o({ heats: 2.9 }).heats === 2);
}

// ---- the plan ----
const setupOf = (over: Record<string, unknown> = {}) => ({ heatPlan: 'manual', heats: 3, heatBy: 'laps', laps: 5, ...over });
{ const a = H.plan({ count: 6, lanes: 2, setup: setupOf(), seed: 11 }), b = H.plan({ count: 6, lanes: 2, setup: setupOf(), seed: 11 }), c = H.plan({ count: 6, lanes: 2, setup: setupOf(), seed: 13 });
  ok('the same seed gives the same plan, another seed another plan', JSON.stringify(a) === JSON.stringify(b) && JSON.stringify(a) !== JSON.stringify(c));
  ok('"I choose" 3 heats for 6 drivers on 2 lanes: 3 heats of 2 drivers, everyone races once', a.length === 3 && a.every((h: SF.HeatSlot[]) => h.length === 2) && H.stats(a, 6, 2).per.every((x: HeatPlanDriverStats) => x.heats === 1));
  const rr = H.plan({ count: 6, lanes: 2, setup: setupOf({ heatPlan: 'roundrobin' }), seed: 3 });
  ok('round robin: every pair of the 6 drivers on 2 lanes meets (15 heats)', rr.length === 15 && H.stats(rr, 6, 2).missingPairs === 0);
}

// ---- is a saved plan still usable ----
{ const good = [[{ p: 0, lane: 0 }, { p: 1, lane: 1 }], [{ p: 2, lane: 0 }]];
  ok('a plan that fits the drivers and the lanes is usable', H.fits(good, 3, 2));
  ok('no plan, an empty plan, or something else is not', !H.fits(undefined, 3, 2) && !H.fits([], 3, 2) && !H.fits('x', 3, 2) && !H.fits([[]], 3, 2) && !H.fits([null], 3, 2));
  ok('a driver that is not there (any more) makes it unusable', !H.fits(good, 2, 2) && !H.fits([[{ p: -1, lane: 0 }]], 3, 2) && !H.fits([[{ p: 1.5, lane: 0 }]], 3, 2));
  ok('so does a lane that the track does not have (any more), or more cars than lanes', !H.fits(good, 3, 1) && !H.fits([[{ p: 0, lane: 2 }]], 3, 2) && !H.fits([[{ p: 0, lane: 0 }, { p: 1, lane: 1 }, { p: 2, lane: 2 }]], 3, 2));
  ok('...and a driver twice in a heat, or two cars in a lane', !H.fits([[{ p: 0, lane: 0 }, { p: 0, lane: 1 }]], 3, 2) && !H.fits([[{ p: 0, lane: 0 }, { p: 1, lane: 0 }]], 3, 2));
}

// ---- what a plan means for the drivers ----
{ const sch = [[{ p: 0, lane: 0 }, { p: 1, lane: 1 }], [{ p: 2, lane: 0 }, { p: 0, lane: 1 }], [{ p: 1, lane: 0 }, { p: 2, lane: 1 }, { p: 3, lane: 2 }]];
  const st = H.stats(sch, 4, 3);
  ok('heats, heats per driver and the lanes of every driver', st.heats === 3 && st.per.map((x: HeatPlanDriverStats) => x.heats).join() === '2,2,2,1' && st.per[0].lanes.join() === '1,1,0' && st.per[1].lanes.join() === '1,1,0' && st.per[3].lanes.join() === '0,0,1');
  ok('the fewest and the most heats, and that they are not equal', st.minHeats === 1 && st.maxHeats === 2 && st.equal === false);
  ok('with whom every driver races (driver 0: 1 and 2; driver 3: 1 and 2)', st.per[0].meets === 2 && st.per[3].meets === 2 && st.per[2].meets === 3);
  ok('pairs that never race together are counted (0-3 never meet)', st.missingPairs === 1);
  ok('lane spread: the biggest difference between the lane a driver used most and least', st.laneSpread === 1 && H.stats([[{ p: 0, lane: 0 }], [{ p: 0, lane: 0 }], [{ p: 0, lane: 1 }]], 1, 2).laneSpread === 1 && H.stats([[{ p: 0, lane: 0 }], [{ p: 0, lane: 0 }]], 1, 2).laneSpread === 2);
  const eq = H.stats([[{ p: 0, lane: 0 }, { p: 1, lane: 1 }]], 2, 2);
  ok('everybody racing the same number of heats is equal', eq.equal && eq.minHeats === 1 && eq.maxHeats === 1 && H.stats([], 0, 2).equal);
}

// ---- the lines above the preview ----
{ const names = ['Alex', 'Sam', 'Kim', 'Lee'], one = [[{ p: 0, lane: 0 }, { p: 1, lane: 1 }], [{ p: 2, lane: 0 }, { p: 3, lane: 1 }]];
  const eq = H.summary({ stats: H.stats(one, 4, 2), setup: setupOf({ heats: 2, laps: 8 }), names });
  ok('equal heats: how many heats of how many laps, and that every driver races one', eq.join(' ') === '2 heats, each 8 laps. Every driver races 1 heat.');
  const tm = H.summary({ stats: H.stats(one, 4, 2), setup: setupOf({ heatBy: 'time', duration: 4 }), names });
  ok('heats of a duration: the time of every heat and of all of them together', tm[0] === '2 heats, each 4 minutes (8 minutes of racing in total).');
  const uneven = H.summary({ stats: H.stats([[{ p: 0, lane: 0 }, { p: 1, lane: 1 }], [{ p: 2, lane: 0 }, { p: 0, lane: 1 }]], 3, 2), setup: setupOf({ heats: 2 }), names });
  ok('unequal heats: a warning with the fewest and the most, why it matters, and what to choose instead (for "I choose")', /do not race the same number of heats: 1 to 2 \(2 race 1, 1 races 2\)/.test(uneven[1]) && /extra heat has an advantage/.test(uneven[1]) && /choose the plan "Same for every driver"/.test(uneven[1]));
  ok('...for round robin it says to turn on "Give everyone the same number of heats", and for the plans that are always equal it says nothing more', /turn on "Give everyone the same number of heats"/.test(H.summary({ stats: H.stats([[{ p: 0, lane: 0 }, { p: 1, lane: 1 }], [{ p: 2, lane: 0 }, { p: 0, lane: 1 }]], 3, 2), setup: setupOf({ heatPlan: 'roundrobin' }), names })[1]) && !/To avoid it/.test(H.summary({ stats: H.stats([[{ p: 0, lane: 0 }, { p: 1, lane: 1 }], [{ p: 2, lane: 0 }, { p: 0, lane: 1 }]], 3, 2), setup: setupOf({ heatPlan: 'perdriver' }), names })[1]));
  ok('one heat is "1 heat", not "1 heats"', H.summary({ stats: H.stats([[{ p: 0, lane: 0 }, { p: 1, lane: 1 }]], 2, 2), setup: setupOf({ heats: 1 }), names })[0] === '1 heat, each 5 laps.');
  const real = H.plan({ count: 13, lanes: 4, setup: setupOf({ heatPlan: 'roundrobin' }), seed: 5 }), rs = H.stats(real, 13, 4);
  ok('round robin with 13 drivers on 4 lanes: every pair meets, and the preview warns that not everyone races the same number of heats', rs.missingPairs === 0 && !rs.equal && H.summary({ stats: rs, setup: setupOf({ heatPlan: 'roundrobin' }), names: Array.from({ length: 13 }, (_, i) => 'D' + i) }).some((t: string) => /do not race the same number/.test(t)));
}


// ---- the plans: a lot of sizes, a few shuffles ----
const sizes: [number, number][] = []; for (let count = 2; count <= 14; count++) for (let lanes = 1; lanes <= 6; lanes++) sizes.push([count, lanes]);
const valid = (sch: SF.HeatSlot[][], count: number, lanes: number) => H.fits(sch, count, lanes);
const every = (fn: (c: number, l: number, seed: number) => boolean) => sizes.every(([c, l]) => [1, 2, 3].every(seed => fn(c, l, seed)));
{
  // same number of heats for everyone
  ok('"every driver races the same number of heats": everybody races exactly that many (1 to 4), at any number of drivers and lanes', [1, 2, 3, 4].every(n => every((c: number, l: number, seed: number) => { const sc = H.plan({ count: c, lanes: l, setup: setupOf({ heatPlan: 'perdriver', heatsEach: n }), seed }); return valid(sc, c, l) && H.stats(sc, c, l).per.every((x: HeatPlanDriverStats) => x.heats === n); })));
  ok('...the number of heats follows (drivers x heats each, shared over the places of a heat) and the heats are as full as they can be (sizes differ by at most one)', [2, 3].every(n => every((c: number, l: number, seed: number) => { const sc = H.plan({ count: c, lanes: l, setup: setupOf({ heatPlan: 'perdriver', heatsEach: n }), seed }), k = Math.min(l, c), sz = sc.map((h: SF.HeatSlot[]) => h.length); return sc.length === Math.ceil(c * n / k) && Math.max(...sz) - Math.min(...sz) <= 1 && Math.max(...sz) <= k; })));
  const e = H.plan({ count: 7, lanes: 4, setup: setupOf({ heatPlan: 'perdriver', heatsEach: 3 }), seed: 1 });
  ok('7 drivers on 4 lanes with 3 heats each: 6 heats of 4, 4, 4, 3, 3, 3 cars', e.length === 6 && e.map((h: SF.HeatSlot[]) => h.length).sort().join() === '3,3,3,4,4,4');
  ok('heats of a driver are against changing opponents: with 8 drivers on 4 lanes and 3 heats each nobody races the same three drivers twice in a row', every((c: number, l: number, seed: number) => c !== 8 || l !== 4 || (() => { const sc = H.plan({ count: 8, lanes: 4, setup: setupOf({ heatPlan: 'perdriver', heatsEach: 3 }), seed }); return new Set(sc.map((h: SF.HeatSlot[]) => h.map((x: SF.HeatSlot) => x.p).sort().join())).size === sc.length; })()));
  // I choose
  ok('"I choose": the number of heats you choose, every heat as full as the track allows, nobody twice in a heat, and at most one heat apart', every((c: number, l: number, seed: number) => { const sc = H.plan({ count: c, lanes: l, setup: setupOf({ heatPlan: 'manual', heats: 5 }), seed }), st = H.stats(sc, c, l); return valid(sc, c, l) && sc.length === 5 && sc.every((h: SF.HeatSlot[]) => h.length === Math.min(l, c)) && st.maxHeats - st.minHeats <= 1; }));
  // round robin
  ok('round robin still makes every pair meet (and a track with one lane gives every driver a heat of their own)', every((c: number, l: number, seed: number) => { const sc = H.plan({ count: c, lanes: l, setup: setupOf({ heatPlan: 'roundrobin' }), seed }); return valid(sc, c, l) && (l === 1 ? sc.length === c : H.stats(sc, c, l).missingPairs === 0); }));
  ok('"Same number of heats for everyone" makes them equal, keeps every pair meeting, and adds few heats (never more than one per driver)', every((c: number, l: number, seed: number) => { if (l === 1) return true; const plain = H.plan({ count: c, lanes: l, setup: setupOf({ heatPlan: 'roundrobin' }), seed }), even = H.plan({ count: c, lanes: l, setup: setupOf({ heatPlan: 'roundrobin', heatEven: 'yes' }), seed }), st = H.stats(even, c, l); return valid(even, c, l) && st.equal && st.missingPairs === 0 && even.length >= plain.length && even.length <= plain.length + c && even.slice(0, plain.length).length === plain.length; }));
  ok('...13 drivers on 4 lanes: 16 heats with 4 to 6 each become 20 heats with 6 each; 7 drivers: 5 heats with 2 to 3 become 7 heats with 4 each', (a => a.length === 20 && H.stats(a, 13, 4).per.every((x: HeatPlanDriverStats) => x.heats === 6))(H.plan({ count: 13, lanes: 4, setup: setupOf({ heatPlan: 'roundrobin', heatEven: 'yes' }), seed: 3 })) && (a => a.length === 7 && H.stats(a, 7, 4).per.every((x: HeatPlanDriverStats) => x.heats === 4))(H.plan({ count: 7, lanes: 4, setup: setupOf({ heatPlan: 'roundrobin', heatEven: 'yes' }), seed: 3 })));
  ok('...the setting off (or missing) leaves round robin as it was', JSON.stringify(H.plan({ count: 7, lanes: 4, setup: setupOf({ heatPlan: 'roundrobin', heatEven: 'no' }), seed: 3 })) === JSON.stringify(H.plan({ count: 7, lanes: 4, setup: setupOf({ heatPlan: 'roundrobin' }), seed: 3 })));
}

// ---- (phase 6) lane rotation is gone: an old setup with "Every lane once" is planned as "Same for every driver" ----
{
  ok('the plans are I choose, same for every driver and round robin', H.PLANS.join() === 'manual,perdriver,roundrobin' && H.rotation === undefined);
  ok('an old "Every lane once" is raced as the same number of heats for every driver', H.optionsOf({ heatPlan: 'rotation' }).plan === 'perdriver' && JSON.stringify(H.plan({ count: 7, lanes: 4, setup: setupOf({ heatPlan: 'rotation', heatsEach: 2 }), seed: 4 })) === JSON.stringify(H.plan({ count: 7, lanes: 4, setup: setupOf({ heatPlan: 'perdriver', heatsEach: 2 }), seed: 4 })));
  ok('...and an old setup is known by its rotation setup or that plan', H.oldRotation({ rotation: 'r1' }) && H.oldRotation({ heatPlan: 'rotation' }) && !H.oldRotation({ heatPlan: 'manual', rotation: '' }) && !H.oldRotation(null));
  const big = H.plan({ count: 20, lanes: 10, setup: setupOf({ heatPlan: 'perdriver', heatsEach: 3 }), seed: 3 });
  ok('20 drivers, 10 cars in a heat (oXigen): 6 full heats, car slots 0 to 9', valid(big, 20, 10) && big.length === 6 && big.every((h: SF.HeatSlot[]) => h.length === 10));
}

// ---- the lanes of every plan are shared as evenly as can be ----
{
  ok('Swap Seats: in every plan, every driver uses the cars evenly: no car slot is used more than once more than another (all sizes, three shuffles each)', ['manual', 'perdriver', 'roundrobin'].every(plan => every((c: number, l: number, seed: number) => H.stats(H.plan({ count: c, lanes: l, setup: setupOf({ sessionType: 'heats', heatCars: 'lanes', heatPlan: plan, heats: 7, heatsEach: 4 }), seed }), c, l).laneSpread <= 1)));
  ok('...and a driver who races no more heats than there are lanes never uses a lane twice', ['manual', 'perdriver', 'roundrobin'].every(plan => every((c: number, l: number, seed: number) => H.stats(H.plan({ count: c, lanes: l, setup: setupOf({ sessionType: 'heats', heatCars: 'lanes', heatPlan: plan, heats: 3, heatsEach: 2 }), seed }), c, l).per.every((x: HeatPlanDriverStats) => x.heats > l || x.lanes.every((n: number) => n <= 1)))));
  const g = [[0, 1], [0, 1], [0, 1], [0, 1]], lanesOf = H.assignLanes(g, 2, H.makeRng(1));
  ok('two drivers in four heats on two lanes: each driver two times in each lane, and never two in a lane', lanesOf.every((h: SF.HeatSlot[]) => h.length === 2 && new Set(h.map((e: SF.HeatSlot) => e.lane)).size === 2) && H.stats(lanesOf, 2, 2).per.every((x: HeatPlanDriverStats) => x.lanes.join() === '2,2'));
  ok('a heat that has fewer cars than lanes leaves lanes empty, and nobody is put in a lane the track does not have', H.assignLanes([[0], [0], [0]], 4, H.makeRng(5)).every((h: SF.HeatSlot[]) => h.length === 1 && h[0].lane >= 0 && h[0].lane < 4) && H.assignLanes([], 3, H.makeRng(1)).length === 0);
}

// ---- colouring the edges (what gives every driver a lane of their own) ----
{ const rnd = H.makeRng(77); let good = true;
  for (let t = 0; t < 200 && good; t++) {
    const drivers = 1 + Math.floor(rnd() * 8), heats = 1 + Math.floor(rnd() * 8), colours = 1 + Math.floor(rnd() * 5), edges = [], dd = Array(drivers).fill(0), hd = Array(heats).fill(0);
    const all = []; for (let u = 0; u < drivers; u++) for (let v = 0; v < heats; v++) all.push([u, v]);
    all.sort(() => rnd() - 0.5);
    for (const [u, v] of all) if (dd[u] < colours && hd[v] < colours) { edges.push([u, v]); dd[u]++; hd[v]++; }
    const col = H.colourEdges(edges, drivers, heats, colours), seenU = new Set(), seenV = new Set();
    good = col.length === edges.length && edges.every(([u, v], n) => { const a = u + ':' + col[n], b = v + ':' + col[n]; const dup = seenU.has(a) || seenV.has(b); seenU.add(a); seenV.add(b); return col[n] >= 0 && col[n] < colours && !dup; });
  }
  ok('colouring: for 200 random graphs, no driver and no heat has a colour twice, with as many colours as the busiest has edges', good);
}

// ---- who races together: seeding by a qualifying ----
{ const ranks8 = [3, 6, 0, 7, 1, 5, 2, 4]; // participant 2 was fastest, then 4, then 6, 0, ...
  const fast4 = new Set([2, 4, 6, 0]);
  const sp = H.plan({ count: 8, lanes: 4, setup: setupOf({ heatPlan: 'manual', heats: 2, heatSeeding: 'speed' }), seed: 3, ranks: ranks8 });
  ok('"by qualifying": the four fastest drivers race together, and their heat is the last one', sp.length === 2 && sp[1].every((e: SF.HeatSlot) => fast4.has(e.p)) && sp[0].every((e: SF.HeatSlot) => !fast4.has(e.p)));
  const mx = H.plan({ count: 8, lanes: 2, setup: setupOf({ heatPlan: 'manual', heats: 4, heatSeeding: 'mixed' }), seed: 3, ranks: ranks8 });
  ok('"mixed": every heat has one of the four fastest and one of the four slowest', mx.length === 4 && mx.every((h: SF.HeatSlot[]) => h.filter((e: SF.HeatSlot) => fast4.has(e.p)).length === 1));
  const same = JSON.stringify(H.plan({ count: 8, lanes: 4, setup: setupOf({ heatPlan: 'manual', heats: 2, heatSeeding: 'speed' }), seed: 3, ranks: ranks8 })) === JSON.stringify(sp);
  ok('the same seed and qualifying give the same plan', same);
  const none = H.plan({ count: 8, lanes: 4, setup: setupOf({ heatPlan: 'manual', heats: 2, heatSeeding: 'speed' }), seed: 3 }), shuffled = H.plan({ count: 8, lanes: 4, setup: setupOf({ heatPlan: 'manual', heats: 2 }), seed: 3 });
  ok('without a qualifying (no ranks) the drivers are shuffled, and the heats are still full', none.length === 2 && none.every((h: SF.HeatSlot[]) => h.length === 4) && valid(none, 8, 4) && shuffled.length === 2);
  const part = H.plan({ count: 6, lanes: 3, setup: setupOf({ heatPlan: 'manual', heats: 2, heatSeeding: 'speed' }), seed: 4, ranks: [0, null, 1, null, 2, undefined] });
  ok('drivers who were not in the qualifying (no rank) are placed last: the three who were race together in the last heat', part[1].map((e: SF.HeatSlot) => e.p).sort().join() === '0,2,4' && part[0].map((e: SF.HeatSlot) => e.p).sort().join() === '1,3,5');
  ok('with the same number of heats for everyone, "by qualifying" keeps the best drivers together heat after heat', (pd => pd.every((h: SF.HeatSlot[]) => { const rs = h.map((e: SF.HeatSlot) => ranks8[e.p]); return Math.max(...rs) - Math.min(...rs) <= 5; }) && H.stats(pd, 8, 4).per.every((x: HeatPlanDriverStats) => x.heats === 2))(H.plan({ count: 8, lanes: 4, setup: setupOf({ heatPlan: 'perdriver', heatsEach: 2, heatSeeding: 'speed' }), seed: 3, ranks: ranks8 })));
  ok('round robin ignores the seeding (it chooses the heats to make everyone meet)', JSON.stringify(H.plan({ count: 6, lanes: 3, setup: setupOf({ heatPlan: 'roundrobin', heatSeeding: 'speed' }), seed: 3, ranks: [0, 1, 2, 3, 4, 5] })) === JSON.stringify(H.plan({ count: 6, lanes: 3, setup: setupOf({ heatPlan: 'roundrobin' }), seed: 3 })));
  ok('the seeding of a setup: shuffled unless it says mixed or speed', H.optionsOf({ heatSeeding: 'mixed' }).seeding === 'mixed' && H.optionsOf({ heatSeeding: 'speed' }).seeding === 'speed' && H.optionsOf({ heatSeeding: 'x' }).seeding === 'random' && H.optionsOf({}).seeding === 'random');
}

// ---- every driver brings a car: everyone keeps their number ----
{
  const plan = (count: number, lanes: number, over: Record<string, unknown>, seed = 1) => H.plan({ count, lanes, setup: setupOf(over), seed }), moved = (sch: SF.HeatSlot[][], n: number, l: number) => H.stats(sch, n, l).per.filter((x: HeatPlanDriverStats) => x.lanes.filter((k: number) => k > 0).length > 1).length;
  const five = plan(5, 10, { heatPlan: 'manual', heats: 3 });
  ok('5 drivers, room for 10, 3 heats: everyone races every heat on numbers 1 to 5, in the order they were chosen', five.length === 3 && five.every((h: SF.HeatSlot[]) => h.map(e => e.p + ':' + e.lane).join() === '0:0,1:1,2:2,3:3,4:4'));
  const club = plan(30, 8, { heatPlan: 'perdriver', heatsEach: 1 });
  ok('30 drivers, 8 at once, one heat each: every heat uses the numbers from 1 up, without a gap', club.length === 4 && club.every((h: SF.HeatSlot[]) => h.map(e => e.lane).join() === h.map((_, k) => k).join()));
  ok('no two on one number in a heat, and none above the cars at once (all plans, all sizes)', ['manual', 'perdriver', 'roundrobin'].every(p => every((c: number, l: number, seed: number) => valid(plan(c, l, { heatPlan: p, heats: 5, heatsEach: 3 }, seed), c, l))));
  ok('as many cars as drivers or more: nobody ever changes', every((c: number, l: number, seed: number) => c > l || moved(plan(c, l, { heatPlan: 'manual', heats: 4 }, seed), c, l) === 0));
  const seats = plan(30, 8, { heatPlan: 'perdriver', heatsEach: 3, sessionType: 'heats', heatCars: 'lanes' }), keep = plan(30, 8, { heatPlan: 'perdriver', heatsEach: 3 });
  const changes = (sch: SF.HeatSlot[][]) => { const own = H.numbersOf(sch, 30); return sch.flat().filter(e => e.lane !== own[e.p]).length; };
  ok('30 drivers, 3 heats each: far fewer changes than when the cars are shared out', changes(keep) * 3 < changes(seats));
  const sum = (sch: SF.HeatSlot[][], over = {}) => H.summary({ stats: H.stats(sch, 30, 8), setup: setupOf({ heatPlan: 'perdriver', heatsEach: 3, ...over }), names: Array(30).fill('x') }).join(' ');
  ok('...and the lines count who has to change, and say nothing of cars that are shared', (moved(keep, 30, 8) === 0 || /takes? another controller in a heat or more/.test(sum(keep))) && !/shared/.test(sum(keep)) && !/another controller/.test(sum(seats, { sessionType: 'heats', heatCars: 'lanes' })));
  ok('one heat: a number that is taken goes to who had to move most, the other gets the lowest free one', JSON.stringify(H.seat([4, 7, 9], () => 2, 4, new Map([[7, 3]]))) === '[{"p":4,"lane":0},{"p":9,"lane":1},{"p":7,"lane":2}]');
}

// ---- the new lines above the preview ----
{ const names = ['A', 'B', 'C', 'D'], sc = H.plan({ count: 4, lanes: 4, setup: setupOf({ sessionType: 'heats', heatCars: 'lanes', heatPlan: 'perdriver', heatsEach: 4 }), seed: 1 });
  ok('every driver drives every car once: the preview says so', H.summary({ stats: H.stats(sc, 4, 4), setup: setupOf({ sessionType: 'heats', heatCars: 'lanes', heatPlan: 'perdriver', heatsEach: 4 }), names }).includes('Every driver drives every car once.'));
  const even = H.plan({ count: 6, lanes: 4, setup: setupOf({ sessionType: 'heats', heatCars: 'lanes', heatPlan: 'perdriver', heatsEach: 3 }), seed: 1 });
  ok('other plans with several heats: the preview says the cars are shared evenly', H.summary({ stats: H.stats(even, 6, 4), setup: setupOf({ sessionType: 'heats', heatCars: 'lanes', heatPlan: 'perdriver', heatsEach: 3 }), names: Array(6).fill('x') }).includes('The cars are shared evenly.'));
  const bad = [[{ p: 0, lane: 0 }, { p: 1, lane: 1 }], [{ p: 0, lane: 0 }, { p: 1, lane: 1 }], [{ p: 0, lane: 0 }, { p: 1, lane: 1 }]];
  ok('a plan that uses one car again and again (from a saved plan, say) is flagged in the preview', H.summary({ stats: H.stats(bad, 2, 2), setup: setupOf({ sessionType: 'heats', heatCars: 'lanes' }), names }).some((t: string) => /not shared evenly/.test(t)));
}

// ---- found by the deliberate-breakage run of 0.93.0 ----
{ const o = H.optionsOf;
  ok('"heats for every driver" is at least 1 (0 and a minus number are mended), and the "same number" setting also accepts a plain true', o({ heatsEach: 0 }).each === 1 && o({ heatsEach: -4 }).each === 1 && o({ heatsEach: 4 }).each === 4 && o({ heatEven: true }).even === true && o({ heatEven: 'yes' }).even === true && o({ heatEven: 'no' }).even === false && o({}).even === false);
  const rep = (pl: SF.HeatSlot[][]) => { const c: Record<string, number> = {}; pl.forEach((g) => { for (let a = 0; a < g.length; a++) for (let b = a + 1; b < g.length; b++) { const k = Math.min(g[a].p, g[b].p) + '-' + Math.max(g[a].p, g[b].p); (c)[k] = ((c)[k] || 0) + 1; } }); return Object.values<number>(c).reduce((s, x) => s + Math.max(0, x - 1), 0); };
  let tot = 0, n = 0; for (const [count, lanes, heats] of [[8, 2, 8], [6, 2, 6], [9, 3, 9], [12, 4, 6]]) for (let seed = 1; seed <= 40; seed++) { tot += rep(H.plan({ count, lanes, setup: setupOf({ heatPlan: 'manual', heats }), seed })); n++; }
  ok('the heats are filled with drivers who have not met yet: on average fewer than 4 repeated meetings in 160 plans (choosing the ones who have met most gives about 11)', tot / n < 4);
  // the extra heats of an even round robin: [0,1] raced twice, 2 with 3 and 4 with 5 once; the two extra heats must not be [2,3] and [4,5] again
  const extra = H.evenOut([[0, 1], [0, 1], [2, 3], [4, 5]], 6, 2, H.makeRng(5)).slice(4).map((g: number[]) => g.slice().sort().join('-'));
  ok('the extra heats of a round robin that is made even match drivers who have met the fewest times', extra.length === 2 && !extra.includes('2-3') && !extra.includes('4-5') && [...extra.join('-').split('-')].sort().join() === '2,3,4,5');
  const two = (l0: number[], l1: number[]) => [[{ p: 0, lane: l0[0] }, { p: 1, lane: l1[0] }], [{ p: 0, lane: l0[1] }, { p: 1, lane: l1[1] }], [{ p: 0, lane: l0[2] }, { p: 1, lane: l1[2] }]];
  const st = H.stats(two([0, 0, 1], [1, 1, 0]), 2, 2);
  ok('"every driver raced once in every lane" is only true when it is exactly once (2 and 1 is not)', st.everyLaneOnce === false && st.laneSpread === 1 && H.stats(two([0, 1, 0], [1, 0, 1]), 2, 2).everyLaneOnce === false && H.stats([[{ p: 0, lane: 0 }, { p: 1, lane: 1 }], [{ p: 0, lane: 1 }, { p: 1, lane: 0 }]], 2, 2).everyLaneOnce === true);
  const names = ['A', 'B'], text = (sch: SF.HeatSlot[][]) => H.summary({ stats: H.stats(sch, 2, 2), setup: setupOf({ sessionType: 'heats', heatCars: 'lanes' }), names });
  ok('a spread of 1 lane use is "shared evenly", a spread of 2 is flagged (3 heats in the same lane, 0 in the other, also 2 in one and 0 in the other)', text(two([0, 0, 1], [1, 1, 0])).includes('The cars are shared evenly.')
    && text([[{ p: 0, lane: 0 }, { p: 1, lane: 1 }], [{ p: 0, lane: 0 }, { p: 1, lane: 1 }]]).some((t: string) => /not shared evenly/.test(t)));
  ok('one heat only says nothing about lanes being shared, and one driver on their own gets no "every driver races" line', !H.summary({ stats: H.stats([[{ p: 0, lane: 0 }, { p: 1, lane: 1 }]], 2, 2), setup: setupOf(), names }).some((t: string) => /shared evenly|not shared/.test(t))
    && !H.summary({ stats: H.stats(H.plan({ count: 1, lanes: 4, setup: setupOf(), seed: 1 }), 1, 4), setup: setupOf(), names: ['A'] }).some((t: string) => /Every driver races/.test(t)));
}

// ---- 0.94.0: the preview and the way of counting ----
{ const uneven = H.plan({ count: 7, lanes: 4, setup: setupOf({ heatPlan: 'manual', heats: 3 }), seed: 1 }), st = H.stats(uneven, 7, 4), names = Array.from({ length: 7 }, (_, i) => 'D' + i);
  const lines = (over: Record<string, unknown>) => H.summary({ stats: st, setup: setupOf({ heatPlan: 'manual', heats: 3, ...over }), names });
  ok('uneven heats added up: the red warning, with both ways out', lines({}).some((t: string) => /do not race the same number/.test(t) && /Same for every driver/.test(t) && /count the average per heat/.test(t)) && !lines({}).some((t: string) => /^Overall result/.test(t)));
  ok('uneven heats as an average: it is fair, said without the red words', lines({ countBy: 'average' }).some((t: string) => /result is the average per heat, so that is fair/.test(t)) && !lines({ countBy: 'average' }).some((t: string) => /do not race the same/.test(t)));
  ok('uneven heats, only the best 1 counts or the worst is dropped: the same number counts, so it is fair', lines({ countBy: 'best', bestHeats: 1 }).some((t: string) => /same number of heats counts for everyone/.test(t)) && lines({ dropWorst: 'yes' }).some((t: string) => /same number of heats counts for everyone/.test(t)) && !lines({ dropWorst: 'yes' }).some((t: string) => /do not race the same/.test(t)));
  ok('the best 2 while some drivers race 1: not fair, and the line about fewer heats', lines({ countBy: 'best', bestHeats: 2 }).some((t: string) => /do not race the same/.test(t)) && lines({ countBy: 'best', bestHeats: 2 }).some((t: string) => /Some drivers race fewer than 2 heats \(1\)/.test(t)));
  ok('the way of counting is the last line, by points only for the bonus', lines({ countBy: 'average', resultBy: 'points', fastestBonus: 2 }).slice(-1)[0] === 'Overall result: the average per heat; 2 bonus points for the fastest lap of every heat.' && lines({ countBy: 'average', resultBy: 'laps', fastestBonus: 2 }).slice(-1)[0] === 'Overall result: the average per heat.');
  const eq = H.stats(H.plan({ count: 4, lanes: 4, setup: setupOf({ heatPlan: 'manual', heats: 2 }), seed: 1 }), 4, 4);
  ok('equal heats say so, whatever the counting, and the fewer-heats line is only for "best N" when heats are uneven and some have fewer than N', H.summary({ stats: eq, setup: setupOf({ heatPlan: 'manual', heats: 2, countBy: 'average' }), names: ['A', 'B', 'C', 'D'] }).some((t: string) => /Every driver races 2 heats/.test(t)) && !H.summary({ stats: eq, setup: setupOf({ heatPlan: 'manual', heats: 2, countBy: 'best', bestHeats: 3 }), names: ['A', 'B', 'C', 'D'] }).some((t: string) => /fewer than/.test(t)));
}

// ---- 0.95.0: the break between heats ----
{ const b = H.breakOf;
  ok('a setup with nothing set has no break and no automatic start', JSON.stringify(b({})) === '{"seconds":0,"auto":false}' && JSON.stringify(b(undefined)) === '{"seconds":0,"auto":false}' && JSON.stringify(b(null)) === '{"seconds":0,"auto":false}');
  ok('the seconds are whole numbers from 0 to 3600 (a text, a minus number or nothing is mended)', b({ breakSeconds: '90' }).seconds === 90 && b({ breakSeconds: 90.9 }).seconds === 90 && b({ breakSeconds: -5 }).seconds === 0 && b({ breakSeconds: 'x' }).seconds === 0 && b({ breakSeconds: 99999 }).seconds === 3600 && b({ breakSeconds: '' }).seconds === 0);
  ok('the clock of a break: seconds as minutes and seconds (65 is 1:05, 5 is 0:05, 600 is 10:00; nothing or a minus number is 0:00, a part of a second counts as the next second)', H.clock(65) === '1:05' && H.clock(5) === '0:05' && H.clock(600) === '10:00' && H.clock(0) === '0:00' && H.clock(-3) === '0:00' && H.clock('x') === '0:00' && H.clock(undefined) === '0:00' && H.clock(59.2) === '1:00' && H.clock(3600) === '60:00' && H.clock(90) === '1:30' && H.clock(119) === '1:59' && H.clock(121) === '2:01');
  ok('automatic start is only "yes" (or true)', b({ breakAuto: 'yes' }).auto === true && b({ breakAuto: true }).auto === true && b({ breakAuto: 'no' }).auto === false && b({ breakAuto: 'x' }).auto === false);
}

// ---- 0.95.0: changing the plan by hand ----
{ const plan0 = [[{ p: 0, lane: 0 }, { p: 1, lane: 1 }, { p: 2, lane: 2 }], [{ p: 3, lane: 0 }, { p: 4, lane: 1 }], [{ p: 5, lane: 2 }, { p: 0, lane: 1 }, { p: 3, lane: 0 }]];
  const copy = JSON.stringify(plan0), sw = (a: number[], b: number[], sch = plan0) => H.swap(sch, { heat: a[0], lane: a[1] }, { heat: b[0], lane: b[1] }, 6, 3);
  const lanesOf = (sch: SF.HeatSlot[][], h: number) => sch[h].map((e: SF.HeatSlot) => e.p + '@' + e.lane).join();
  let r = sw([0, 0], [0, 2]);
  ok('two places in the same heat swap their lanes (drivers 0 and 2 in heat 1)', r.schedule && lanesOf(r.schedule, 0) === '2@0,1@1,0@2' && lanesOf(r.schedule, 1) === lanesOf(plan0, 1));
  r = sw([0, 1], [1, 1]);
  ok('two places in different heats swap the drivers: driver 1 (heat 1, lane 2) and driver 4 (heat 2, lane 2)', r.schedule && lanesOf(r.schedule, 0) === '0@0,4@1,2@2' && lanesOf(r.schedule, 1) === '3@0,1@1');
  r = sw([1, 2], [0, 2]);
  ok('a driver moves to an empty place in another heat when the other place is empty (heat 2 has no one in lane 3: driver 2 swaps with the empty place)', r.schedule && lanesOf(r.schedule, 0) === '0@0,1@1' && lanesOf(r.schedule, 1) === '3@0,4@1,2@2');
  r = sw([1, 1], [1, 2]);
  ok('...and within a heat a driver moves into the empty lane', r.schedule && lanesOf(r.schedule, 1) === '3@0,4@2');
  ok('the plan that was given is not changed', JSON.stringify(plan0) === copy);
  ok('a changed plan still fits (no driver twice in a heat, no lane twice, no empty heat)', [sw([0, 0], [0, 2]), sw([0, 1], [1, 1]), sw([1, 2], [0, 2]), sw([1, 1], [1, 2])].every(x => H.fits(x.schedule, 6, 3)));
  ok('a driver who would be in the same heat twice is refused, with a sentence (driver 0 of heat 1 swaps with driver 5 of heat 3, where driver 0 already races)', (x => x.error === 'That would put a driver in the same heat twice.' && !x.schedule)(sw([0, 0], [2, 2])));
  ok('...also when it is the other driver who would be there twice (driver 3 of heat 2 swaps with driver 5 of heat 3, where driver 3 already races)', sw([1, 0], [2, 2]).error === 'That would put a driver in the same heat twice.');
  const lone = [[{ p: 0, lane: 0 }], [{ p: 1, lane: 0 }, { p: 2, lane: 1 }]];
  ok('a heat can not be left without drivers (the only driver of heat 1 moves into an empty place of heat 2)', H.swap(lone, { heat: 0, lane: 0 }, { heat: 1, lane: 2 }, 3, 3).error === 'A heat needs at least one driver.');
  ok('...and the other way round (driver 5 of heat 3 swaps with driver 3 of heat 2: driver 3 would be in heat 3 twice)', sw([2, 2], [1, 0]).error === 'That would put a driver in the same heat twice.');
  ok('the same place twice, two empty places and places that are not in the plan are refused', sw([0, 0], [0, 0]).error === 'Those are the same place.' && sw([1, 2], [1, 2]).error === 'Those are the same place.' && H.swap(lone, { heat: 0, lane: 1 }, { heat: 0, lane: 2 }, 3, 3).error === 'Both places are empty.'
    && sw([0, 0], [9, 0]).error === 'That place is not in the plan.' && sw([0, 0], [0, 3]).error === 'That place is not in the plan.' && sw([-1, 0], [0, 0]).error === 'That place is not in the plan.' && H.swap(undefined, { heat: 0, lane: 0 }, { heat: 0, lane: 1 }, 1, 2).error === 'That place is not in the plan.' && H.swap(plan0, { heat: 0.5, lane: 0 }, { heat: 0, lane: 1 }, 6, 3).error === 'That place is not in the plan.');
  const many = H.plan({ count: 9, lanes: 4, setup: setupOf({ heatPlan: 'perdriver', heatsEach: 4 }), seed: 5 });
  let good = 0, bad = 0, tries = 0;
  for (let h1 = 0; h1 < many.length; h1++) for (let l1 = 0; l1 < 4; l1++) for (let h2 = 0; h2 < many.length; h2++) for (let l2 = 0; l2 < 4; l2++) { const x = H.swap(many, { heat: h1, lane: l1 }, { heat: h2, lane: l2 }, 9, 4); tries++; if (x.schedule) { good++; if (!H.fits(x.schedule, 9, 4) || H.stats(x.schedule, 9, 4).per.map((q: HeatPlanDriverStats) => q.heats).join() !== H.stats(many, 9, 4).per.map((q: HeatPlanDriverStats) => q.heats).join()) bad++; } }
  ok(`every swap that is allowed keeps the plan valid and every driver's number of heats (${good} of ${tries} swaps in a plan of 9 drivers, 4 heats each, are allowed)`, good > 0 && bad === 0);
}
{ const k = (over = {}) => H.planKey({ count: 6, lanes: 4, setup: setupOf({ heatPlan: 'manual', heats: 3 }), seed: 9, ranks: null, ...over });
  ok('the key of a plan: the same for the same plan', k() === k() && k({ ranks: null }) === k({ ranks: undefined }));
  ok('...another for another number of drivers, lanes, seed or qualifying', k() !== k({ count: 7 }) && k() !== k({ lanes: 3 }) && k() !== k({ seed: 10 }) && k() !== k({ ranks: [0, 1, 2, 3, 4, 5] }) && k({ ranks: [0, 1, 2, 3, 4, 5] }) !== k({ ranks: [1, 0, 2, 3, 4, 5] }));
  ok('...another for other heat settings (plan, heats, heats for every driver, equal heats, seeding)', k() !== k({ setup: setupOf({ heatPlan: 'roundrobin' }) }) && k() !== k({ setup: setupOf({ heatPlan: 'manual', heats: 4 }) }) && H.planKey({ count: 6, lanes: 4, setup: setupOf({ heatPlan: 'perdriver', heatsEach: 2 }), seed: 9 }) !== H.planKey({ count: 6, lanes: 4, setup: setupOf({ heatPlan: 'perdriver', heatsEach: 3 }), seed: 9 })
    && H.planKey({ count: 6, lanes: 4, setup: setupOf({ heatPlan: 'roundrobin', heatEven: 'no' }), seed: 9 }) !== H.planKey({ count: 6, lanes: 4, setup: setupOf({ heatPlan: 'roundrobin', heatEven: 'yes' }), seed: 9 }) && k() !== k({ setup: setupOf({ heatPlan: 'manual', heats: 3, heatSeeding: 'speed' }) }));
  ok('...but not for the length of a heat, the points, the way of counting or the break (a changed plan stays)', k() === k({ setup: setupOf({ heatPlan: 'manual', heats: 3, laps: 12, heatBy: 'time', duration: 4, resultBy: 'points', countBy: 'average', dropWorst: 'yes', fastestBonus: 2, tieBreak: 'wins', breakSeconds: 60, breakAuto: 'yes' }) }));
}

// ---- 0.96.0: finals in words ----
{ const names = ['Alex', 'Sam', 'Kim', 'Lee', 'Max', 'Eva'], sch = [[{ p: 0, lane: 0 }, { p: 1, lane: 1 }], [{ p: 2, lane: 0 }, { p: 3, lane: 1 }], [{ p: 4, lane: 0 }, { p: 5, lane: 1 }]];
  const sum = (over: Record<string, unknown>) => H.summary({ stats: H.stats(sch, 6, 2), setup: setupOf({ heats: 3, laps: 8, ...over }), names });
  ok('without finals nothing is said about them', sum({}).join(' ') === sum({ finals: 'none' }).join(' ') && !sum({}).some((l: string) => /final/i.test(l)));
  ok('a final A: how many drivers, and that everyone keeps their controller', sum({ finals: 'a' }).includes('Then a final A with the best 2 drivers of the heat result. Everyone keeps their controller in a final.'));
  ok('...the finals decide the places by default', sum({ finals: 'a' }).includes('The finals decide the final places: the heat result only decides who races in which final.'));
  ok('...or the final is added to the heat result', sum({ finals: 'a', finalMode: 'added' }).includes('What a driver scores in a final is added to the heat result.') && !sum({ finals: 'a', finalMode: 'added' }).some((l: string) => /decide the final places/.test(l)));
  ok('a final B races before the final A and is said first (6 drivers, 2 cars in a heat: 2 and 2)', sum({ finals: 'ab' }).includes('Then a final A with the best 2 drivers of the heat result, after a final B with the next 2 drivers. Everyone keeps their controller in a final.'));
  const three = H.summary({ stats: H.stats([[{ p: 0, lane: 0 }, { p: 1, lane: 1 }], [{ p: 2, lane: 0 }, { p: 0, lane: 1 }]], 3, 2), setup: setupOf({ heats: 2, finals: 'ab' }), names });
  ok('with one driver left over there is no final B, and it says why', three.some((l: string) => /^Then a final A with the best 2 drivers of the heat result \(only one driver is left over, so there is no final B\)\./.test(l)));
  const all = H.summary({ stats: H.stats([[{ p: 0, lane: 0 }, { p: 1, lane: 1 }]], 2, 2), setup: setupOf({ heats: 1, finals: 'ab' }), names });
  ok('...and when everybody is in the final A, that there is no final B', all.some((l: string) => /all the drivers, so there is no final B/.test(l)));
  const one = H.summary({ stats: H.stats([[{ p: 0, lane: 0 }, { p: 1, lane: 1 }]], 2, 1), setup: setupOf({ heats: 1, finals: 'a' }), names });
  ok('with one car in a heat there are no finals, and it says so', one.includes('No finals: with one car in a heat or one driver nobody can race against anybody.'));
  ok('a final of its own length is mentioned (laps, or minutes for a race by time); the length of a heat is not', sum({ finals: 'a', finalLaps: 12 }).includes('A final is 12 laps long.') && sum({ finals: 'a', heatBy: 'time', duration: 4, finalDuration: 6 }).includes('A final is 6 minutes long.') && !sum({ finals: 'a', finalLaps: 0 }).some((l: string) => /long\./.test(l)) && !sum({ finals: 'a', heatBy: 'time', finalLaps: 12 }).some((l: string) => /laps long/.test(l)));
  ok('a race by time says nothing about a length of 0 minutes (and not about laps either)', !sum({ finals: 'a', heatBy: 'time', duration: 4 }).some((l: string) => /long\./.test(l)) && !sum({ finals: 'a', heatBy: 'time', duration: 4, finalDuration: 0 }).some((l: string) => /long\./.test(l)));
  ok('the finals do not change the plan: the plan key stays the same', H.planKey({ count: 6, lanes: 2, setup: setupOf({ heats: 3 }), seed: 1 }) === H.planKey({ count: 6, lanes: 2, setup: setupOf({ heats: 3, finals: 'ab', finalMode: 'added', finalLaps: 5 }), seed: 1 }));
}
{ const fin = { finalMode: 'added', byPoints: true };
  ok('ordinals: 1st 2nd 3rd 4th 11th 12th 13th 21st 22nd 23rd 101st 111th', [1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101, 111].map(H.ordinal).join() === '1st,2nd,3rd,4th,11th,12th,13th,21st,22nd,23rd,101st,111th');
  ok('the Final column: the final and the place, just the final before it was raced, nothing for a driver who is in no final', H.finalCell({ finalName: 'A', finalPos: 1 }) === 'Final A: 1st' && H.finalCell({ finalName: 'B', finalPos: 3 }) === 'Final B: 3rd' && H.finalCell({ finalName: 'A', finalPos: null }) === 'Final A' && H.finalCell({ finalName: 'A' }) === 'Final A' && H.finalCell({ finalName: null, finalPos: null }) === '' && H.finalCell({}) === '');
  ok('race names: heats and finals (a saved result with a final field is a final)', H.raceName({ heat: 2 }) === 'Heat 2' && H.raceName({ heat: 3, final: 'B' }) === 'Final B' && H.raceName({ heat: 4, final: 'A', rows: [] }) === 'Final A');
  ok('what the finals did, in one sentence', H.finalsSaid({ finalMode: 'added' }) === 'What a driver scores in a final is added to the heat result.' && H.finalsSaid({ finalMode: 'places' }) === 'The finals decide the final places.' && H.finalsSaid({}) === 'The finals decide the final places.' && H.finalsSaid(undefined) === 'The finals decide the final places.');
  const row = { score: 25, heatScore: 20, counted: 2, heats: 3, finalPos: 1, finalPoints: 5, finalLaps: 5 };
  ok('the Result column of a final that is added: the heat part, the final and the sum', H.scoreText(row, { countBy: 'total' }, fin) === '20 (2 of 3 heats) + 5 final = 25' && H.scoreText(row, { countBy: 'average' }, fin) === '20 avg (2 of 3 heats) + 5 final = 25');
  ok('...a saved row of a driver who was in no final has no final fields at all: nothing is added (and no NaN)', H.scoreText({ score: 9, counted: 2, heats: 2 }, { countBy: 'total' }, fin) === '9' && H.scoreText({ score: 9, heatScore: 9, counted: 2, heats: 2, finalName: 'B' }, { countBy: 'total' }, fin) === '9');
  ok('...by laps it is the laps of the final that come on top', H.scoreText({ ...row, finalLaps: 7, score: 27 }, { countBy: 'total' }, { finalMode: 'added', byPoints: false }) === '20 (2 of 3 heats) + 7 final = 27');
  ok('...nothing is added for a driver who is in no final, and nothing when the finals decide the places or the caller has no final information (as before)', H.scoreText({ score: 9, heatScore: 9, counted: 3, heats: 3, finalPos: null }, { countBy: 'total' }, fin) === '9' && H.scoreText(row, { countBy: 'total' }, { finalMode: 'places', byPoints: true }) === '25 (2 of 3 heats)' && H.scoreText(row, { countBy: 'total' }) === '25 (2 of 3 heats)' && H.scoreText({ score: 9, counted: 2, heats: 2 }, { countBy: 'average' }) === '9 avg');
}

// ---- 1.24.0: a heat race that was interrupted: the state of the heats as plain data, and back ----
{ const people = [0, 1, 2].map(i => ({ driverId: 'd' + i, carId: 'c' + i, driverName: 'D' + i, carName: 'car' + i }));
  const sched = [[{ p: 0, lane: 0 }, { p: 1, lane: 1 }], [{ p: 1, lane: 0 }, { p: 2, lane: 1 }], [{ p: 2, lane: 0 }, { p: 0, lane: 1 }]];
  const mkH = (o: { schedule?: SF.HeatSlot[][]; finals?: string } = {}) => E.createHeatRace({ participants: people, schedule: o.schedule || sched, resultBy: 'laps', points: [], lanes: 2, finals: o.finals || 'none' });
  const fake = (a: number, b: number) => ({ standings: () => [{ pos: 1, car: { participant: a, laps: [1, 1], total: 2, best: 1 } }, { pos: 2, car: { participant: b, laps: [1], total: 2, best: 1 } }] });
  const A = mkH({ finals: 'a' }); A.record(fake(0, 1)); A.record(fake(1, 2));
  const snap = A.snapshot(), plain = JSON.parse(JSON.stringify(snap));
  ok('the snapshot of the heats is plain data: it goes through JSON and comes back the same', JSON.stringify(plain) === JSON.stringify(snap) && snap.v === 1 && snap.idx === 2 && snap.results.length === 2 && JSON.stringify(snap.schedule) === JSON.stringify(sched));
  ok('...it is a copy: later heats are not in it', (A.record(fake(2, 0)), snap.results.length === 2 && snap.idx === 2));
  const B = mkH({ finals: 'a' }), done = JSON.parse(JSON.stringify(snap));
  ok('it goes back into a heat race made with the same settings: the heats that are done, and the same overall result', B.restore(done) === true && B.idx === 2 && B.results.length === 2 && JSON.stringify(B.overall()) === JSON.stringify((() => { const C = mkH({ finals: 'a' }); C.record(fake(0, 1)); C.record(fake(1, 2)); return C.overall(); })()));
  ok('...the next heat is the one after the heats that are done', B.hasNext() && B.raceName(B.idx) === 'Heat 3' && JSON.stringify(B.entries().map((e: { participant: number }) => e.participant)) === JSON.stringify([2, 0]));
  done.results.push({ heat: 3, rows: [] }); done.idx = 3; const F = mkH({ finals: 'a' });
  ok('the finals come back: the plan of the final (a snapshot of before phase 6 with lane picks still fits; its picks are not read)', (A.finalPlan !== null) && (F.restore({ ...JSON.parse(JSON.stringify(A.snapshot())), picks: { A: [{ p: 0, lane: 1 }] } }) === true) && F.idx === 3 && F.finalPlan.length === 1 && F.finalPlan[0].name === 'A' && F.finalNow().drivers.length === F.finalPlan[0].drivers.length && F.entries()[0].lane === 0 && F.isFinal() && !('picks' in F.snapshot()));
  const bad = (_name: string, change: (s2: Record<string, unknown>) => void, mk2 = () => mkH({ finals: 'a' })) => { const t = mk2(), before = JSON.stringify(t.snapshot()), s2 = JSON.parse(JSON.stringify(snap)); change(s2); return t.restore(s2) === false && JSON.stringify(t.snapshot()) === before; };
  ok('a snapshot that does not fit is refused and changes nothing: nothing at all, another version, no list of results', [null, undefined, 'x', {}].every(x => mkH().restore(x) === false) && bad('v', (s2) => { s2.v = 2; }) && bad('results', (s2) => { delete s2.results; }));
  ok('...a number of heats that is not the number of results, or more than there are', bad('count', (s2) => { s2.idx = 1; }) && bad('many', (s2) => { s2.idx = 9; s2.results = new Array(9).fill({ rows: [] }); }) && bad('neg', (s2) => { s2.idx = -1; s2.results = []; }));
  ok('...other heats (another plan, so other drivers or lanes)', bad('plan', (s2) => { s2.schedule = sched.slice(0, 2); }) && bad('lane', (s2) => { s2.schedule = [[{ p: 0, lane: 1 }, { p: 1, lane: 0 }], ...sched.slice(1)]; }));
  ok('...a final that is missing or is another one, a driver that is not there', (() => { const T = mkH({ finals: 'a' }); const s3 = JSON.parse(JSON.stringify(A.snapshot())); const t1 = mkH({ finals: 'a' }); const f1 = JSON.parse(JSON.stringify(s3)); f1.finalPlan = null; const f2 = JSON.parse(JSON.stringify(s3)); f2.finalPlan[0].name = 'B'; const f3 = JSON.parse(JSON.stringify(s3)); f3.finalPlan[0].drivers = [0, 9]; return t1.restore(f1) === false && T.restore(f2) === false && mkH({ finals: 'a' }).restore(f3) === false && T.idx === 0 && T.results.length === 0; })());
  ok('a heat race without finals needs no plan of the final', mkH().restore(JSON.parse(JSON.stringify(snap))) === true && (() => { const N = mkH(); N.restore({ v: 1, schedule: sched, idx: 1, results: [{ heat: 1, rows: [] }], finalPlan: null, picks: {} }); return N.idx === 1 && N.finalPlan === null; })()); }

console.log(fails ? `\n${fails} HEAT PLAN TESTS FAILED` : '\nheats: all PASSED');
process.exit(fails ? 1 : 0);
