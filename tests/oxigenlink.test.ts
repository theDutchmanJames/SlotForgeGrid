'use strict';
// The oXigen link (renderer/oxigenlink.ts) against the virtual dongle as a Web Serial port (OxigenSim.asPort()): connect (DTR, version,
// sync, then STOP), refusals, laps as events, the race state, the keep-alive, STOP before close and on a lost link, and the capture log.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createSim } = require('../renderer/oxigensim.js');
const OL = require('../renderer/oxigenlink.js');
const H = require('../renderer/hardware.js');
type Tx = { kind: string; race: string | null; sync: boolean; maxSpeed: number; pit: string };
type Ev = { type: string; id: number; laps: number; lapMs?: number | null; [k: string]: unknown };

const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
async function until(f: () => boolean, ms = 3000) {
  const end = Date.now() + ms;
  while (!f()) {
    if (Date.now() > end) throw new Error('timed out');
    await wait(5);
  }
}
// a link on a virtual dongle; every test closes it (the port's timers stop with it)
function rig(sim: Record<string, unknown> = {}, link: Record<string, unknown> = {}) {
  const s = createSim({ cars: 3, ...sim }),
    port = s.asPort(5),
    L = OL.createLink({ keepAliveMs: 0, minGapMs: 0, ...link }),
    events: Ev[] = [],
    statuses: boolean[] = [];
  L.on((e: Ev) => events.push(e));
  L.onStatus((on: boolean) => statuses.push(on));
  const signals: unknown[] = [];
  const setSignals = port.setSignals;
  port.setSignals = async (x: unknown) => {
    signals.push(x);
    return setSignals(x);
  };
  const states = () => (s.txLog as Tx[]).filter(t => t.kind === 'state');
  return { s, port, L, events, statuses, signals, states };
}

test('connect: DTR on, the version question, the sync frame, then STOP; the records flow and the cars appear', async () => {
  const { s, port, L, statuses, signals, states } = rig();
  try {
    assert.equal(await L.open(port), true, L.error);
    assert.equal(L.connected, true);
    assert.equal(L.synced, true);
    assert.equal(L.version.text, '4.14', 'the newest published dongle, 4.14a');
    assert.deepEqual(statuses, [true]);
    assert.deepEqual(signals, [{ dataTerminalReady: true }]);
    const kinds = (s.txLog as Tx[]).map(t => (t.kind === 'state' ? (t.sync ? 'sync' : t.race) : t.kind));
    assert.deepEqual(kinds.slice(0, 3), ['version-query', 'sync', 'stop']);
    assert.equal(s.synced, true);
    assert.equal(s.state, 'stop');
    await until(() => L.cars().length === 3);
    assert.deepEqual(
      L.cars().map((c: { id: number }) => c.id),
      [1, 2, 3]
    );
    const c = L.cars()[0];
    assert.equal(c.online, true);
    assert.equal(c.firmware, '4.16');
    assert.equal(states().length, 2);
  } finally {
    await L.close();
  }
});

test('refused with a clear reason: old firmware, oXigen 3, not activated, no answer', async () => {
  for (const [sim, why] of [
    [{ version: [4, 10] }, /too old.*4\.13/],
    [{ version: [3, 16] }, /oXigen 3/],
    [{ activated: false }, /not activated/]
  ] as [Record<string, unknown>, RegExp][]) {
    const { port, L, statuses } = rig(sim);
    assert.equal(await L.open(port), false);
    assert.match(L.error, why);
    assert.equal(L.connected, false);
    assert.equal(L.opening, false);
    assert.deepEqual(statuses, []);
    assert.equal(port.readable, null, 'the port is closed again');
  }
  // a port that never answers
  const { s, port, L } = rig({}, { versionTimeoutMs: 60 });
  s.write = () => {};
  assert.equal(await L.open(port), false);
  assert.match(L.error, /did not answer/);
  assert.equal(port.readable, null);
});

test('refusal() and options(): the version matrix and the defaults', () => {
  assert.equal(OL.refusal({ major: 4, minor: 13, text: '4.13' }), '');
  assert.equal(OL.refusal({ major: 5, minor: 0, text: '5.00' }), '');
  assert.match(OL.refusal({ major: 4, minor: 12, text: '4.12' }), /too old/);
  assert.match(OL.refusal(null), /5 seconds/);
  assert.deepEqual(OL.options(null), {
    pit: 'entry',
    maxSpeed: 255,
    paceSpeed: 128,
    pauseLaps: 'drop',
    idle: 'stop',
    lapTime: 'timer',
    rfPower: 3
  }); // (rfPower: R3, the radio power)
  assert.deepEqual(OL.options({ pit: 'none', maxSpeed: 300, paceSpeed: 40, pauseLaps: 'count', idle: 'free', lapTime: 'field' }), {
    pit: 'none',
    maxSpeed: 255,
    paceSpeed: 40,
    pauseLaps: 'count',
    idle: 'free',
    lapTime: 'field',
    rfPower: 3
  });
});

test('the race state goes out once per change (no duplicates), and the trackers follow it: laps arrive as events with their time', async () => {
  const { s, port, L, events, states } = rig();
  try {
    assert.equal(await L.open(port), true, L.error);
    const n = states().length;
    assert.equal(L.setState({ race: 'stop' }), false, 'the same frame is not sent twice');
    assert.equal(states().length, n);
    assert.equal(L.setState({ race: 'run', maxSpeed: 200, pit: 'none' }), true);
    await until(() => s.state === 'run');
    const last = states()[states().length - 1];
    assert.equal(last.race, 'run');
    assert.equal(last.maxSpeed, 200);
    assert.equal(last.pit, 'none');
    await wait(150);
    s.lap(2);
    await until(() => events.some(e => e.type === 'lap' && e.id === 2));
    const lap = events.find(e => e.type === 'lap' && e.id === 2)!;
    assert.equal(lap.laps, 1);
    assert.equal(lap.step, 1);
    assert.equal(lap.source, 'timer');
    assert.ok((lap.lapMs as number) > 0, 'the dongle timer measured the lap');
    assert.equal(lap.raceState, 'run');
    s.pit(3, true);
    await until(() => events.some(e => e.type === 'pit-in' && e.id === 3));
    s.trackCall(1);
    await until(() => events.some(e => e.type === 'trackcall' && e.id === 1));
    assert.equal(L.cars().find((c: { id: number }) => c.id === 2).laps, 1);
    assert.equal(L.cars().find((c: { id: number }) => c.id === 2).lastLapMs, lap.lapMs);
  } finally {
    await L.close();
  }
});

test('frames keep at least the minimum gap; the last state wins', async () => {
  const { port, L, states } = rig({}, { minGapMs: 80 });
  try {
    assert.equal(await L.open(port), true, L.error);
    const n = states().length;
    L.setState({ race: 'run' });
    L.setState({ race: 'pause' });
    L.setState({ race: 'flag', maxSpeed: 90 });
    await wait(20);
    assert.equal(states().length, n, 'nothing yet: the stop went out a moment ago');
    await until(() => states().length > n);
    await wait(120);
    const sent = states().slice(n);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].race, 'flag');
    assert.equal(sent[0].maxSpeed, 90);
  } finally {
    await L.close();
  }
});

test('keep-alive: the current frame again every interval', async () => {
  const { port, L, states } = rig({}, { keepAliveMs: 40 });
  try {
    assert.equal(await L.open(port), true, L.error);
    L.setState({ race: 'pause' });
    const n = states().length;
    await wait(190);
    const again = states().slice(n);
    assert.ok(again.length >= 3, 'repeated ' + again.length + ' times');
    assert.ok(again.every(t => t.race === 'pause'));
  } finally {
    await L.close();
  }
});

test('STOP before the port closes; emergencyStop sends STOP at once', async () => {
  const { s, port, L, statuses, states } = rig();
  assert.equal(await L.open(port), true, L.error);
  L.setState({ race: 'run', pit: 'none' });
  await until(() => s.state === 'run');
  assert.equal(L.emergencyStop(), true);
  await until(() => s.state === 'stop');
  L.setState({ race: 'run' });
  await until(() => s.state === 'run');
  await L.close();
  const last = states()[states().length - 1];
  assert.equal(last.race, 'stop');
  assert.equal(last.pit, 'none', 'the pit rule stays with the STOP');
  assert.equal(s.state, 'stop');
  assert.equal(L.connected, false);
  assert.deepEqual(statuses, [true, false]);
  assert.equal(port.readable, null);
  assert.equal(L.emergencyStop(), false, 'nothing to send to once closed');
  assert.ok(L.lines.some((l: string) => /STOP sent before closing/.test(l)));
});

test('a lost link: the cars stopped if it can still be sent (PAUSE mid-race, which does not zero the dongle), the status says so, and the error is in plain words', async () => {
  const { s, port, L, statuses, states } = rig();
  assert.equal(await L.open(port), true, L.error);
  L.setState({ race: 'run' });
  await until(() => s.state === 'run');
  await port.close(); // (the cable is pulled: the stream ends under the link)
  await until(() => statuses.length === 2);
  assert.deepEqual(statuses, [true, false]);
  assert.equal(L.connected, false);
  assert.match(L.error, /lost/);
  assert.equal(states()[states().length - 1].race, 'pause');
  assert.ok(L.lines.some((l: string) => /link lost/.test(l)));
  // reconnected: it reopens in PAUSE (no Stop then Start mid-race), with the lap counts of before
  assert.equal(await L.open(port), true, L.error);
  assert.equal(states()[states().length - 1].race, 'pause');
  assert.ok(L.lines.some((l: string) => /reconnected: the lap counts go on/.test(l)));
  await L.close();
  // not racing (STOP was the state): STOP, and after close() the next open starts afresh with STOP
  assert.equal(await L.open(port), true, L.error);
  await port.close();
  await until(() => statuses.length === 6);
  assert.equal(states()[states().length - 1].race, 'stop');
  await L.close(); // (nothing left to close: harmless)
});

test('the capture log: frames sent and bytes received, as a file that passes the capture check', async () => {
  const { s, port, L } = rig();
  try {
    assert.equal(await L.open(port), true, L.error);
    L.setState({ race: 'run' });
    await wait(100);
    s.lap(1);
    await wait(60);
    L.note('car 1 over the line');
    assert.ok(L.lines.some((l: string) => /->\s+11 B\s+06 06 06 06/.test(l) && /version query/.test(l)));
    assert.ok(L.lines.some((l: string) => /->\s+11 B\s+0f ff/.test(l)));
    assert.ok(L.lines.some((l: string) => /<-\s+13 B\s+8/.test(l)));
    assert.ok(L.lines.some((l: string) => /NOTE {2}car 1 over the line/.test(l)));
    assert.ok(L.lines.some((l: string) => /NOTE {2}car 1 lap 1/.test(l)));
    const text = L.captureText({ version: '1.0.0', when: new Date(2026, 11, 11, 20, 0, 0) });
    assert.match(text, /^SlotForge Grid 1\.0\.0 - Slot\.it oXigen dongle 4\.14 capture/);
    const check = H.inspectCapture(text);
    assert.ok(check.bytes > 0 && check.chunks > 0);
    assert.equal(check.sessions, 1);
    assert.match(H.captureFileName('oxigen-dongle'), /^oxigen-dongle-capture-log\.txt$/);
  } finally {
    await L.close();
  }
});
