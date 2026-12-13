'use strict';
// Phase 7 of the Carrera plan: AppConnect 30369 over Bluetooth LE (renderer/carrerable.ts). The serial link (carreralink.ts) runs unchanged
// over a Bluetooth port, here a fake BluetoothDevice over the virtual Control Unit (CarreraSim with transport 'ble'), in real time: the framing
// (bare commands, one write each; replies without their letter, split notifications put together), the readValue and write-with-response
// fallbacks, one GATT operation at a time, the watchdog (AppConnect frozen while the link is up) and a dropped link, and the page's
// remembered choice between the cable and Bluetooth.
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../renderer/carreraprotocol.js');
const { createSim } = require('../renderer/carrerasim.js');
const { createLink } = require('../renderer/carreralink.js');
const B = require('../renderer/carrerable.js');

const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
async function until(f: () => boolean, ms = 2000) {
  const end = Date.now() + ms;
  while (!f()) {
    if (Date.now() > end) return false;
    await wait(5);
  }
  return true;
}
const commands = (dev: any) => dev.writes.filter((t: string) => t !== '?'); // any: the fake device (untyped in the tests)

test('the UUIDs and the name are those of AppConnect', () => {
  assert.equal(B.UUID.name, 'Control_Unit');
  assert.equal(B.UUID.service, '39df7777-b1b4-b90b-57f1-7144ae4e4a6a');
  assert.equal(B.UUID.write, '39df8888-b1b4-b90b-57f1-7144ae4e4a6a');
  assert.equal(B.UUID.notify, '39df9999-b1b4-b90b-57f1-7144ae4e4a6a');
});

test('Bluetooth framing: bare commands, one write each; data replies without their letter; the link works unchanged', async () => {
  const sim = createSim({ version: '5337', transport: 'ble', cars: [] });
  const dev = B.fakeDevice(sim);
  const port = B.createPort(dev);
  const link = createLink();
  assert.equal(await link.open(port, { name: 'AppConnect · Control_Unit' }), true);
  assert.equal(link.transport, 'ble');
  assert.equal(port.mode, 'notify');
  assert.equal(link.version, '5337', 'the 5-character version reply got its 0 back');
  assert.equal(dev.writes[0], '0');
  await until(() => link.counts.polls > 5, 1000);
  assert.ok(link.counts.polls > 5, 'it polls whenever it is idle: ' + link.counts.polls);
  assert.ok(link.status && link.status.start === 0, 'the status reply got its ? back and decoded');
  assert.equal(await link.send({ cmd: 'press', key: 2 }), true, 'T is answered by its bare letter');
  assert.equal(await link.send({ cmd: 'word', word: 7, address: 0, value: 1 }), true);
  for (const w of dev.writes) assert.ok(!w.includes('"') && !w.includes('$'), 'no serial framing on Bluetooth: ' + w);
  assert.deepEqual(commands(dev).slice(1), ['T22', P.encode({ cmd: 'word', word: 7, address: 0, value: 1 })]);
  sim.lap(3);
  await until(() => link.lines.some((l: string) => /\|\?3/.test(l)));
  assert.equal(link.counts.invalid, 0, 'no bad frames');
  assert.equal(link.maxInFlight, 1, 'one request in flight');
  assert.equal(dev.maxGatt, 1, 'one GATT operation at a time');
  assert.ok(
    link.lines.some((l: string) => /over Bluetooth LE/.test(l)),
    'the capture log says Bluetooth'
  );
  assert.equal(sim.violations.length, 0);
  await link.close();
  assert.equal(dev.gatt.connected, false, 'disconnecting lets AppConnect go (one central at a time)');
});

test('Bluetooth framing: a version with its 0, and notifications split in two, are read', async () => {
  const sim = createSim({ version: '5339', transport: 'ble', cars: [], bleVersionLetter: true });
  const dev = B.fakeDevice(sim, { splitOver: 4 });
  const link = createLink();
  const crossings: number[] = [];
  link.on((e: { type: string; address: number }) => {
    if (e.type === 'crossing') crossings.push(e.address);
  });
  assert.equal(await link.open(B.createPort(dev)), true);
  assert.equal(link.version, '5339');
  sim.lap(2);
  sim.lap(5);
  assert.ok(await until(() => crossings.length === 2), 'both crossings read from split notifications');
  assert.deepEqual(crossings.sort(), [2, 5]);
  assert.equal(link.counts.invalid, 0);
  await link.close();
});

test('the framer alone: the repairs of the Bluetooth replies', () => {
  const f = P.createFramer('ble');
  assert.deepEqual(f.push('53379$'), ['053379']);
  assert.deepEqual(f.push('053379$'), ['053379']);
  assert.deepEqual(f.push('T'), ['T']);
  assert.deepEqual(f.push('#'), ['#']);
  assert.deepEqual(f.push(':0'), []);
  assert.equal(f.push('00000000000=$')[0][0], '?', 'a poll reply in two pieces gets its ?');
});

test('notifications that never start: the value is read after each write', async () => {
  const sim = createSim({ version: '5339', transport: 'ble', cars: [] });
  const dev = B.fakeDevice(sim, { noNotify: true });
  const port = B.createPort(dev, { notifyMs: 100 });
  const link = createLink();
  assert.equal(await link.open(port), true);
  assert.equal(port.mode, 'read');
  assert.ok(
    link.lines.some((l: string) => /reading after each write/.test(l)),
    'the log says so'
  );
  await wait(150);
  assert.ok(link.status, 'the status is read');
  assert.equal(dev.maxGatt, 1, 'reads and writes one at a time');
  await link.close();
});

test('a refused write without response: the port writes with response from then on', async () => {
  const sim = createSim({ version: '5339', transport: 'ble', cars: [] });
  const dev = B.fakeDevice(sim, { refuseWithout: true });
  const port = B.createPort(dev);
  const link = createLink();
  assert.equal(await link.open(port), true);
  assert.equal(port.writeMode, 'with');
  await link.close();
});

test('the watchdog: AppConnect frozen while the link stays up is a lost link; the same port connects again', async () => {
  const sim = createSim({ version: '5339', transport: 'ble', cars: [] });
  const dev = B.fakeDevice(sim);
  const port = B.createPort(dev);
  const link = createLink({ bleWatchdogMs: 300, bleReplyMs: 100, watchdogMs: 60000 });
  assert.equal(await link.open(port), true);
  await wait(50);
  sim.stall(900); // (no replies, while the Bluetooth link itself is still connected)
  assert.ok(dev.gatt.connected);
  assert.ok(await until(() => !link.connected, 1500), 'the Bluetooth watchdog fires, not the 60 s serial one');
  assert.equal(link.lost, true);
  assert.match(link.error, /No answer from the Control Unit for 0\.3 s\. AppConnect may have frozen/);
  assert.ok(link.counts.timeouts >= 1);
  assert.equal(await link.send({ cmd: 'press', key: 1 }), false, 'nothing is sent while the link is lost');
  await until(() => !dev.gatt.connected);
  assert.equal(dev.gatt.connected, false, 'the frozen connection is let go');
  await wait(900);
  assert.equal(await link.open(port), true, 'back on the same port');
  assert.equal(link.reconnects, 1);
  assert.equal(dev.connects, 2);
  assert.ok(link.gap && link.gap.to > link.gap.from);
  await link.close();
});

test('the default Bluetooth watchdog is 3.5 s', async () => {
  let t = 0;
  const sim = createSim({ version: '5339', transport: 'ble', cars: [] });
  const dev = B.fakeDevice(sim);
  const link = createLink({ now: () => t + performance.now() });
  assert.equal(await link.open(B.createPort(dev)), true);
  await wait(30);
  sim.stall(60000);
  t += 2500;
  await wait(120);
  assert.equal(link.connected, true, 'still connected after 2.5 s of silence');
  t += 2000;
  assert.ok(await until(() => !link.connected, 3000), 'lost after 3.5 s');
  assert.match(link.error, /3\.5 s/);
  await link.close();
});

test('a dropped Bluetooth link (gattserverdisconnected) is lost at once', async () => {
  const sim = createSim({ version: '5339', transport: 'ble', cars: [] });
  const dev = B.fakeDevice(sim);
  const port = B.createPort(dev);
  const link = createLink();
  assert.equal(await link.open(port), true);
  await wait(50);
  dev.drop();
  assert.ok(await until(() => link.lost, 500), 'lost without waiting for the watchdog');
  assert.match(link.error, /Bluetooth connection to AppConnect dropped/);
  assert.equal(port.drops, 1);
  assert.equal(await link.open(port), true, 'it connects again');
  await link.close();
});

test('AppConnect busy with another central (the phone app): a reason, no connection', async () => {
  const sim = createSim({ version: '5339', transport: 'ble', cars: [] });
  const dev = B.fakeDevice(sim);
  dev.busy = true;
  const link = createLink();
  assert.equal(await link.open(B.createPort(dev)), false);
  assert.match(link.error, /Could not connect to AppConnect over Bluetooth.*close the Carrera app/);
});

test('asking for AppConnect: only Control_Unit with its service; nothing picked is null', async () => {
  const seen: unknown[] = [];
  const sim = createSim({ version: '5339', transport: 'ble', cars: [] });
  const bt = {
    requestDevice: async (o: unknown) => {
      seen.push(o);
      return B.fakeDevice(sim);
    }
  };
  const got = await B.request({ bluetooth: bt });
  assert.deepEqual(seen[0], { filters: [{ name: 'Control_Unit' }], optionalServices: [B.UUID.service] });
  assert.equal(got.port.transport, 'ble');
  assert.match(got.name, /AppConnect/);
  const none = await B.request({
    bluetooth: {
      requestDevice: async () => {
        throw Object.assign(new Error('User cancelled'), { name: 'NotFoundError' });
      }
    }
  });
  assert.equal(none, null);
  assert.throws(() => B.fakeDevice(createSim({ transport: 'serial' })), /transport/);
});

test('the connection choice is remembered in the Carrera options, the fuel choice kept', async () => {
  assert.equal(B.linkChoice({}), 'cable', 'the cable is the default');
  assert.equal(B.linkChoice({ cuOptions: { link: 'ble' } }), 'ble');
  assert.equal(B.linkChoice({ cuOptions: { link: 'nonsense' } }), 'cable');
  assert.deepEqual(B.withLinkChoice({ cuOptions: { fuelSource: 'cu' } }, 'ble'), { cuOptions: { fuelSource: 'cu', link: 'ble' } });
  // the device page's own setter, through api.setSettings as the page saves
  const g = globalThis as any; // any: the page globals the device page reads (state, api)
  const saved: unknown[] = [];
  g.state = { settings: { cuOptions: { fuelSource: 'cu' } } };
  g.api = {
    setSettings: async (patch: Record<string, unknown>) => {
      saved.push(patch);
      return { ...g.state.settings, ...patch };
    }
  };
  try {
    const ui = require('../renderer/carreraui.js');
    await ui.setLink('ble');
    assert.deepEqual(saved[0], { cuOptions: { fuelSource: 'cu', link: 'ble' } });
    assert.equal(B.linkChoice(g.state.settings), 'ble', 'remembered');
    assert.equal(g.state.settings.cuOptions.fuelSource, 'cu');
    await ui.setLink('cable');
    assert.equal(B.linkChoice(g.state.settings), 'cable');
  } finally {
    delete g.state;
    delete g.api;
  }
});

// (performance review, finding 6) a long session over the fake: its list of writes is a ring of the newest, the total counts them all
test('the fake device keeps the newest writes only, and counts them all', async () => {
  const sim = createSim({ version: '5339', transport: 'ble', cars: [] });
  const dev = B.fakeDevice(sim);
  const server = await dev.gatt.connect();
  const service = await server.getPrimaryService(B.UUID.service);
  const w = await service.getCharacteristic(B.UUID.write);
  for (let i = 0; i < 6000; i++) await w.writeValueWithoutResponse(P.text('?'));
  dev.gatt.disconnect();
  assert.ok(dev.writes.length <= 5000, `writes: ${dev.writes.length}`);
  assert.equal(dev.writesTotal, 6000);
  assert.equal(dev.writes.at(-1), '?');
});
