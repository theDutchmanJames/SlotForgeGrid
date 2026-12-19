'use strict';
// Choosing the Carrera Control Unit over Bluetooth (bluetooth-pick.ts, main.ts 'select-bluetooth-device') with fake events and a fake clock:
// Electron fires the event again and again until its callback is answered; one request stays one request, the picker opens once and is never
// cancelled by a later event, and the only unit is taken only when the scan is over or at the time limit.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createBluetoothPicker, LIMIT_MS } = require('../bluetooth-pick.js');

type Dev = { deviceId: string; deviceName: string };
const A: Dev = { deviceId: 'A', deviceName: 'Control_Unit' },
  B: Dev = { deviceId: 'B', deviceName: 'Control_Unit' },
  X: Dev = { deviceId: 'X', deviceName: 'Headphones' };

// a fake clock, Electron's events and the app's picker
function rig() {
  let now = 0;
  const due: { at: number; fn: () => void; id: number }[] = [];
  let next = 1;
  const timers = {
    set: (fn: () => void, ms: number) => {
      const id = next++;
      due.push({ at: now + ms, fn, id });
      return id;
    },
    clear: (id: unknown) => {
      const i = due.findIndex(d => d.id === id);
      if (i >= 0) due.splice(i, 1);
    }
  };
  const r = {
    asked: [] as string[][],
    updates: [] as string[][],
    answers: [] as string[],
    pickerAnswer: null as ((id: string) => void) | null,
    at(ms: number) {
      // run the timers due up to this time
      for (;;) {
        due.sort((a, b) => a.at - b.at);
        const d = due[0];
        if (!d || d.at > ms) break;
        due.shift();
        now = d.at;
        d.fn();
      }
      now = ms;
    },
    // Electron fires the event with the devices found so far, and the callback of the request
    event(devices: Dev[]) {
      picker.onEvent(devices, (id: string) => r.answers.push(id));
    }
  };
  const picker = createBluetoothPicker({
    timers,
    ask: (kind: string, list: { portId: string }[], answer: (id: string) => void) => {
      assert.equal(kind, 'bluetooth');
      r.asked.push(list.map(d => d.portId));
      r.pickerAnswer = answer;
    },
    update: (_kind: string, list: { portId: string }[]) => r.updates.push(list.map(d => d.portId))
  });
  return { r, picker };
}

test('two Control Units: the picker opens once; later events only update its list and never cancel the request', () => {
  const { r, picker } = rig();
  r.event([A]);
  r.at(500);
  r.event([A, B]);
  assert.deepEqual(r.asked, [['A', 'B']], 'the picker opens as soon as a second unit is found');
  r.at(3000);
  r.event([A, B, X]);
  r.at(4000);
  r.event([A, B, X, { deviceId: 'C', deviceName: 'Control_Unit' }]);
  r.at(20000);
  assert.deepEqual(r.asked, [['A', 'B']], 'never asked again, not even at the time limit');
  assert.deepEqual(r.answers, [], 'and never cancelled');
  assert.deepEqual(r.updates, [['A', 'B', 'C']], 'the open picker hears of the third unit');
  assert.equal(picker.pending(), true);
  r.pickerAnswer!('B');
  assert.deepEqual(r.answers, ['B'], 'the choice answers the request, once');
  r.pickerAnswer!('A');
  assert.deepEqual(r.answers, ['B'], 'a second answer does nothing');
  assert.equal(picker.pending(), false);
});

test('a second Control Unit found after 2 seconds still gets the picker (the first one is not taken by itself)', () => {
  const { r } = rig();
  r.event([A]);
  r.at(2500);
  assert.deepEqual(r.answers, [], 'one unit is not taken 2 s after it is found');
  r.event([A, B]);
  assert.deepEqual(r.asked, [['A', 'B']]);
  r.pickerAnswer!('A');
  assert.deepEqual(r.answers, ['A']);
});

test('one Control Unit is taken by itself when the scan goes idle, or at the time limit', () => {
  const idle = rig();
  idle.r.event([A, X]);
  idle.r.at(4000);
  assert.deepEqual(idle.r.answers, []);
  idle.r.event([A, X]); // (Electron's idle event: the same devices again)
  assert.deepEqual(idle.r.answers, ['A'], 'taken at the end of the scan');
  assert.deepEqual(idle.r.asked, [], 'no picker for one unit');
  idle.r.at(30000);
  assert.deepEqual(idle.r.answers, ['A'], 'answered once');

  const late = rig();
  late.r.event([A]);
  late.r.at(LIMIT_MS - 1);
  assert.deepEqual(late.r.answers, []);
  late.r.at(LIMIT_MS);
  assert.deepEqual(late.r.answers, ['A'], 'taken at the time limit');
  assert.equal(LIMIT_MS, 15000);
});

test('a name that arrives later is not the idle event; no Control Unit at the end cancels the request', () => {
  const { r } = rig();
  r.event([{ deviceId: 'A', deviceName: '' }]);
  r.event([A]); // (the same device, now with its name: something changed)
  assert.deepEqual(r.answers, []);
  const none = rig();
  none.r.event([X]);
  none.r.event([X]);
  assert.deepEqual(none.r.answers, [''], 'nothing to connect to: cancelled');
  const quiet = rig();
  quiet.r.event([X]);
  quiet.r.at(LIMIT_MS);
  assert.deepEqual(quiet.r.answers, ['']);
});

test('a new request after the answer starts again', () => {
  const { r, picker } = rig();
  r.event([A]);
  r.at(LIMIT_MS);
  assert.deepEqual(r.answers, ['A']);
  r.event([A, B]);
  assert.equal(picker.pending(), true);
  assert.deepEqual(r.asked, [['A', 'B']]);
  r.pickerAnswer!('');
  assert.deepEqual(r.answers, ['A', ''], 'cancelled in the picker');
});

test('main.ts hands the Bluetooth event to the picker', () => {
  const { code, has } = require('./source.cts');
  const m = code('main.js');
  assert.ok(has(m, "require('./bluetooth-pick').createBluetoothPicker("));
  assert.ok(has(m, 'btPicker.onEvent(devices, callback)'));
  assert.ok(!m.includes('setTimeout(scanDone, 2000)'), 'no decision 2 s after the first device');
});

test('a Scalextric ARC powerbase: taken when it is the only one, the picker for two, never one in its update mode', () => {
  const { isUnit } = require('../bluetooth-pick.js');
  const P1 = { deviceId: 'P1', deviceName: 'Scalextric ARC  ' },
    P2 = { deviceId: 'P2', deviceName: 'Scalextric ARC  ' },
    DFU = { deviceId: 'D', deviceName: 'DfuArcBL' };
  assert.equal(isUnit('Scalextric ARC  ', 'Control_Unit'), true);
  assert.equal(isUnit('DfuArcBL', 'Control_Unit'), false);
  assert.equal(isUnit('Control_Unit', 'Control_Unit'), true);
  assert.equal(isUnit('Headphones', 'Control_Unit'), false);
  const one = rig();
  one.r.event([P1, DFU, X]);
  one.r.event([P1, DFU, X]);
  assert.deepEqual(one.r.answers, ['P1'], 'the only powerbase, when the scan is over');
  const two = rig();
  two.r.event([P1, P2]);
  assert.deepEqual(two.r.answers, [], 'two powerbases: never picked by itself');
  assert.deepEqual(two.r.asked, [['P1', 'P2']], 'the person chooses');
  const dfu = rig();
  dfu.r.event([DFU]);
  dfu.r.event([DFU]);
  assert.deepEqual(dfu.r.answers, [''], 'a powerbase in its update mode is never connected to');
});
