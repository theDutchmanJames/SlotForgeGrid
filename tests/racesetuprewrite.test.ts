// Race Settings rewrite (1.86.0): this deliberately checks the contract of the
// new form rather than the old controls it replaces.
const assert = require('assert');
const schema = require('../schema.js').racesetups;
const RaceSystems = require('../renderer/racesystems.js');
const Words = require('../renderer/setupwords.js');

const keys = schema.fields.map((f: SF.SchemaFieldDef) => f.key);
const field = (key: string) => schema.fields.find((f: SF.SchemaFieldDef) => f.key === key);
const group = (id: string) => schema.groups.find((g: { id: string }) => g.id === id);

// (2.4.0, Setup Sheet) Race Settings is split: Length, Points and finals, Start lights, The first lap and a red flag, Track Call
assert.equal(group('length').title, 'Length');
assert.equal(group('scoring').title, 'Points and finals');
assert.equal(group('lights').title, 'Start lights');
assert.equal(group('start').title, 'The first lap and a red flag');
assert.equal(group('call').title, 'Track Call and the yellow flag'); // (SlotForge Grid, preview trackcall-per-device: the oXigen call and the yellow)
assert.equal(group('cuflags').title, 'Flags on a Carrera track');
assert.equal(group('screens').title, 'Screen and sound');
assert(!schema.groups.some((g: { id: string }) => ['yellow', 'pads'].includes(g.id)));
assert(!keys.some((k: string) => ['lightsAfter', 'yellowTarget', 'yellowPoints', 'padPoints', 'padDamage', 'padSeconds', 'padLaps', 'padChamp', 'trackcall'].includes(k)));

assert.equal(field('pitHold').group, 'service');
assert.equal(field('restartAfterRed').group, 'start');
assert.equal(field('firstLap').group, 'start');
assert.equal(field('lightsMin').group, 'lights');
assert.equal(field('lightsMax').group, 'lights');
assert.deepEqual(field('trackCallAction').options.map((x: string[]) => x[0]), ['yellowred', 'yellow', 'red', 'power', 'none']);
assert.equal(field('trackCallAction').group, 'call');
assert.equal(field('trackCallYellowPower').group, 'call');
assert.equal(field('trackCallRedPower'), undefined, 'the power under Red is gone: the device stops the cars');
assert.equal(field('trackcallWindow').group, 'call');

assert.deepEqual(RaceSystems.ITEMS.map((x: { key: string }) => x.key), ['fuel', 'penalty', 'damage', 'safetycar', 'tyrewear', 'weather', 'pushsave', 'bop']);
assert(RaceSystems.setupHtml({ fuelRules: 'fuel-1', disabledSystems: '' }).includes('system-fuel'));

const rail = Words.rail({ sessionType: 'race', raceBy: 'laps', laps: 10, lightsMin: 1, lightsMax: 5, trackCallAction: 'yellowred' }, { defaults: {}, shown: () => true });
assert(rail.length.rail.includes('10 laps'));
assert(rail.race.rail.includes('10 laps'));
assert.equal(rail.start.rail, 'Lights 1–5 s · Track Call yellow, then red');
assert.equal(rail.advanced.rail, 'Lap times only');

console.log('RACE SETUP REWRITE TESTS PASSED');
