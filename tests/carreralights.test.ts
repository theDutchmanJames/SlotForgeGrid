'use strict';
// SlotForge Grid, Carrera start lights (docs/previews/carrera-start-lights.html, option A): with the Carrera Control Unit chosen, the Start
// lights part shows that the Control Unit runs its own lights (the gantry and the facts) instead of the two times, which are kept in the setup for
// a race on another device; firmware 3.30 says to press START on the Control Unit; "This race in one line" and the rail say it too.
const test = require('node:test'),
  assert = require('node:assert/strict');
const DW = require('../renderer/devicewords.js'),
  SW = require('../renderer/setupwords.js'),
  RF = require('../renderer/railform.js'),
  schema = require('../schema.js');

type Rec = Record<string, any>; // any: the schema's fields and the words, read by name

const shown = (f: Rec, device: string) =>
  require('../renderer/devicefacts.js').shown(f, (k: string) => (({ sessionType: 'race' }) as Rec)[k], device);

test('the Start lights part per device: the two times on oXigen, the Control Unit lights on Carrera; the stored times are kept', () => {
  const F: Rec[] = schema.racesetups.fields,
    by = (k: string) => F.find(f => f.key === k)!;
  assert.deepEqual(
    ['lightsMin', 'lightsMax', 'cuLightsNote'].filter(k => shown(by(k), 'oxigen')),
    ['lightsMin', 'lightsMax']
  );
  assert.deepEqual(
    ['lightsMin', 'lightsMax', 'cuLightsNote'].filter(k => shown(by(k), 'carrera')),
    ['cuLightsNote']
  );
  for (const device of ['arcpro', 'none'])
    assert.deepEqual(
      ['lightsMin', 'lightsMax', 'cuLightsNote'].filter(k => shown(by(k), device)),
      ['lightsMin', 'lightsMax'],
      device
    );
  assert.equal(by('lightsMin').transient, undefined, 'the times stay settings of the setup (only hidden on a Carrera track)');
  assert.equal(by('cuLightsNote').transient, true);
  const g = schema.racesetups.groups.find((x: Rec) => x.id === 'culights');
  assert.deepEqual([g.title, g.note], ['Start lights', 'Who runs the lights, and how a start goes']);
});

test('the Control Unit lights: the gantry and the facts, START from the PC (3.31 and later) or on the Control Unit (3.30)', () => {
  const get = (k: string) => ({ lightsMin: 1, lightsMax: 5 })[k as 'lightsMin'];
  const new_ = DW.note('culights', { get, firmware: { version: '3.39', keys: true } });
  assert.match(
    new_,
    /<span class="gantry" aria-hidden="true">(<i class="r"><\/i>){3}<i><\/i><i><\/i><\/span><b>The Control Unit runs its own lights\.<\/b>/
  );
  assert.match(new_, /<span>Start<\/span><span>Start race presses START on the Control Unit twice: all red, then the count\.<\/span>/);
  assert.match(new_, /<span>The lights<\/span><span>Five lights about a second apart, then out\./);
  assert.match(new_, /<span>A jump start<\/span><span>The Control Unit says it, not which car\./);
  assert.match(new_, /The times set for SlotForge's own lights \(1–5 s\) are kept for a race on another device\./);
  const old = DW.note('culights', { get, firmware: { version: '3.30', keys: false } });
  assert.match(old, /Press START on the Control Unit twice: this firmware \(3\.30\) cannot be started from the PC\./);
  assert.match(
    DW.note('culights', { get: () => '' }),
    /\(Firmware 3\.31 or later; with older firmware, press START on the Control Unit\.\)/,
    'not connected: both'
  );
  assert.match(DW.note('culights', { get: (k: string) => ({ lightsMin: 3, lightsMax: 3 })[k as 'lightsMin'] }), /\(3 s\)/);
});

test('This race in one line and the rail: "Lights: the Control Unit" and "Yellow: pace car" on a Carrera track, a grey device tag', () => {
  const s = { sessionType: 'race', raceBy: 'laps', laps: 50, lightsMin: 1, lightsMax: 5 };
  const defaults = { lightsMin: 1, lightsMax: 5 }; // (as the form gives them: the standard values)
  const cu = SW.rail(s, { device: 'carrera', defaults }).start,
    ox = SW.rail(s, { device: 'oxigen', defaults }).start;
  assert.equal(cu.rail, 'Lights: the Control Unit · Yellow: pace car');
  assert.match(cu.row, /the Control Unit runs the start lights, yellow sends the pace car out; START on the Control Unit pauses the race/i);
  assert.equal(cu.state, 'dev');
  assert.equal(ox.rail, 'Lights 1–5 s · Track Call yellow, then red');
  assert.equal(ox.state, 'plain');
  assert(!/lights/.test(SW.rail(s, { device: 'carrera' }).race.rail), 'no lights in the race line on a Carrera track');
  // the rail's tag of Start and flags
  const el: Rec = {};
  RF.sync((id: string) => (id === 'rs-dot-start' ? el : null), { start: cu }, null);
  assert.deepEqual([el.className, el.textContent], ['rsdot dev', 'Control Unit']);
});
