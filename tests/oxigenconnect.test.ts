'use strict';
// oXigen Connect (docs/previews/oxigen-guide-connect.html 1A and 2A): the setup guide's card says what to do first and has one Connect that
// finds the dongle by its own USB ID (1FEE:0002; the main process picks the one port, serial-pick.ts) and proves it by its firmware reply.
// The card says looking, connected (the firmware and the controllers that are switched on) or nothing found with a checklist, Try again and
// Choose it myself. The device page's Connection has the same Connect, the port list behind Choose it myself. Here on the virtual dongle.
const test = require('node:test');
const assert = require('node:assert/strict');
const { cleanWish, decide } = require('../serial-pick.js');
const { createSim } = require('../renderer/oxigensim.js');

type Rec = Record<string, any>; // any: the page globals and stand-ins the tests set and read

const g = globalThis as Rec;
g.state = { settings: { timingHw: 'oxigen' } };
g.api = {
  setSettings: async (patch: Rec) => {
    g.state.settings = { ...g.state.settings, ...patch };
    return g.state.settings;
  }
};
g.esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"]/g, c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }) as Record<string, string>)[c]);
g.Hardware = { ...require('../renderer/hardware.js'), timingChosen: () => 'oxigen' }; // (devices.ts adds the oXigen dongle to the list; not loaded here)
g.OxigenLink = require('../renderer/oxigenlink.js');
g.OxigenSim = require('../renderer/oxigensim.js');
g.ConnectCard = require('../renderer/connectcard.js');
g.Devices = { register: (d: Rec) => (g.Devices.def = d), get: () => null };
// (the desktop app's Web Serial: the card can look for the dongle)
Object.defineProperty(g.navigator, 'serial', { value: { addEventListener: () => {}, getPorts: async () => [] }, configurable: true });
const ui = require('../renderer/oxigenui.js');

// a dongle on a USB port (the virtual one, made to look real: its USB ID and not virtual)
function dongle(o: Rec = {}) {
  const sim = createSim({ cars: [{ id: 1 }, { id: 4 }, { id: 7 }], ...o }),
    port = sim.asPort();
  port.virtual = false;
  port.getInfo = () => ({ usbVendorId: 0x1fee, usbProductId: 0x0002 });
  return { sim, port };
}
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
async function until(f: () => boolean, ms = 5000) {
  const end = Date.now() + ms;
  while (!f()) {
    if (Date.now() > end) return false;
    await wait(10);
  }
  return true;
}

test("the auto-pick: the dongle's own USB ID picks the one dongle; none is not found; several show the list of those", () => {
  const wish = cleanWish(ui.OX_USB);
  assert.deepEqual(wish, { vendorId: 0x1fee, productId: 0x0002 });
  const ox = { portId: 'p4', displayName: 'USB Serial Device', vendorId: 0x1fee, productId: 0x0002 },
    ox2 = { portId: 'p6', displayName: 'USB Serial Device', vendorId: '8174', productId: '2' },
    ftdi = { portId: 'p5', displayName: 'USB Serial Port', vendorId: 0x0403, productId: 0x6001 },
    other = { portId: 'p8', displayName: 'Slot.it something else', vendorId: 0x1fee, productId: 0x0001 },
    bt = { portId: 'p7', displayName: 'Standard Serial over Bluetooth link' };
  assert.deepEqual(decide([ftdi, ox, bt], wish), { pick: 'p4' }, 'one dongle: picked without a list');
  assert.deepEqual(decide([ftdi, bt, other], wish), { none: true }, 'no dongle: not found (another 1FEE product is not one)');
  assert.deepEqual(decide([ox, ftdi, ox2], wish), { ask: [ox, ox2] }, 'two dongles: the list of those two');
});

test('the guide card before connecting: the three steps, one Connect, a virtual one, the hint', () => {
  const html = ui.connectHtml();
  assert.match(html, /data-ox-connect="guide"/);
  assert.match(html, /<h3>Connect your oXigen dongle<\/h3>/);
  assert.match(html, /Plug the blue dongle \(O204b, firmware 4.13 or later\) into a USB port\./);
  assert.match(html, /Switch at least one controller on: it talks to the dongle by radio\./);
  assert.match(html, /Close the Slot.it software: only one program can use the dongle\./);
  assert.match(html, /data-ox-c="connect">Connect</);
  assert.match(html, /No track at hand: a virtual one/);
  assert.match(html, /Grid finds the dongle on the USB ports by itself\. It reconnects by itself next time\./);
  assert.doesNotMatch(html, /Choose its port/);
});

test("Connect asks for the dongle's USB ID only, connects, says the firmware and the controllers that are on; remembered", async () => {
  const { port } = dongle();
  const asked: Rec[] = [];
  try {
    const ok = await ui.findConnect({
      pick: async (usb: Rec) => {
        asked.push(usb);
        return { port, name: 'COM7' };
      }
    });
    assert.equal(ok, true);
    assert.deepEqual(asked, [{ vendorId: 0x1fee, productId: 0x0002 }], "the dongle's own USB ID");
    assert.deepEqual(g.state.settings.oxDevice, { vid: 0x1fee, pid: 0x0002 }, 'remembered: it connects by itself next time');
    assert(
      await until(
        () =>
          ui
            .link()
            .cars()
            .filter((r: Rec) => r.online).length === 3
      ),
      'the three controllers report'
    );
    const html = ui.connectHtml();
    assert.match(html, /Connected: oXigen dongle · firmware 4\.14/);
    assert.match(html, /Controller 1<\/span>.*Controller 4<\/span>.*Controller 7<\/span>/);
    assert.match(html, /switched on · the next step names them/);
    assert.doesNotMatch(html, /data-ox-c="connect"/, 'no Connect once connected');
    assert.doesNotMatch(html, /Plug the blue dongle/, 'the steps are done');
    const page = ui.connectionHtml();
    assert.match(page, /data-ox-c="disconnect">Disconnect</);
    assert.match(page, /COM7.* is connected · dongle firmware 4\.14/);
    assert.doesNotMatch(page, /Choose it myself/, 'no list of ports while connected');
  } finally {
    await ui.close();
  }
});

test('the looking state: Looking… while Web Serial is asked', async () => {
  let answer: (v: null) => void = () => {};
  const busy = ui.findConnect({ pick: () => new Promise(r => (answer = r)) });
  await wait(0);
  assert.equal(ui.connectState.state, 'looking');
  assert.match(ui.connectHtml(), /Looking for the oXigen dongle on the USB ports…/);
  assert.match(ui.connectHtml(), /disabled>Looking…</);
  assert.match(ui.connectionHtml(), /Looking for the oXigen dongle on the USB ports…/);
  answer(null);
  assert.equal(await busy, false);
});

test('nothing found: the checklist, Try again and Choose it myself, on the card and on the page', async () => {
  assert.equal(await ui.findConnect({ pick: async () => null }), false);
  for (const html of [ui.connectHtml(), ui.connectionHtml()]) {
    assert.match(html, /No oXigen dongle found on the USB ports\./);
    assert.match(html, /Is the blue dongle plugged in\? Try another USB port, or without a hub\./);
    assert.match(html, /Is the Slot.it software \(or another race program\) still open\? Close it\./);
    assert.match(html, /The yellow dongle \(O204a\) is not recommended with oXigen 4: use the blue O204b\./);
    assert.match(html, /data-ox-c="connect">Try again</);
    assert.match(html, /data-ox-c="myself">Choose it myself \(the list of ports\)</);
  }
  assert.match(ui.connectHtml(), /No track at hand: a virtual one/);
  // a dongle that answers with an old firmware is refused, and the card says why
  const { port } = dongle({ version: [4, 10] });
  assert.equal(await ui.findConnect({ pick: async () => ({ port, name: 'COM9' }) }), false);
  assert.match(ui.connectHtml(), /No oXigen dongle found[\s\S]*4\.1/);
});

test('the page: Connect finds the dongle, the list of ports is behind Choose it myself; Use the virtual dongle stays', async () => {
  await ui.findConnect({ pick: async () => null }); // (back to a plain state below)
  const all: Rec[] = [];
  const { port } = dongle();
  try {
    const ok = await ui.chooseMyself({
      pick: async (o?: Rec) => {
        all.push(o || {});
        return { port, name: 'COM3' };
      }
    });
    assert.equal(ok, true);
    assert.deepEqual(all, [{}], 'Choose it myself: no USB filter, every port');
    assert.equal(ui.connectState.state, 'idle');
  } finally {
    await ui.close();
  }
  const page = ui.connectionHtml();
  assert.match(page, /data-ox-c="connect">Connect</);
  assert.match(page, /data-ox-c="virtual"[^>]*>Use the virtual dongle</);
  assert.match(page, /data-ox-c="myself"[^>]*>Choose it myself</);
  assert.doesNotMatch(page, /Find the dongle/);
  // nothing chosen in the list: said, and Try again is offered
  assert.equal(await ui.chooseMyself({ pick: async () => null }), false);
  assert.match(ui.connectionHtml(), /No port chosen\./);
});

test('a virtual one: connected as the virtual oXigen dongle', async () => {
  try {
    assert.equal(await ui.useVirtual(), true);
    assert.match(ui.connectHtml(), /Connected: the virtual oXigen dongle · firmware 4\.\d+/);
  } finally {
    await ui.close();
  }
});

test('two devices with the USB numbers of the dongle: Grid goes on to the next one until a dongle answers', async () => {
  const was = g.state.settings,
    serial = g.navigator.serial;
  let ports: Rec[] = [];
  Object.defineProperty(g.navigator, 'serial', { value: { addEventListener: () => {}, getPorts: async () => ports }, configurable: true });
  g.state.settings = { timingHw: 'oxigen', oxDevice: { vid: 0x1fee, pid: 0x0002 } };
  const count = (p: Rec) => {
    const open = p.open;
    p.opened = 0;
    p.open = async (o: unknown) => {
      p.opened++;
      return open(o);
    };
    return p;
  };
  const silent = (): Rec => {
    const p: Rec = { getInfo: () => ({ usbVendorId: 0x1fee, usbProductId: 0x0002 }), setSignals: async () => {}, close: async () => {} };
    p.open = async () => {
      p.readable = new ReadableStream();
      p.writable = new WritableStream();
    };
    return p;
  };
  const wrong = count(silent()),
    right = count(dongle().port);
  try {
    ports = [wrong, right];
    assert.equal(await g.Devices.def.autoConnect(), true, 'the second one is the dongle');
    assert.deepEqual([wrong.opened, right.opened], [1, 1]);
    await ui.close();
    assert.equal(await g.Devices.def.connect(), true);
    assert.deepEqual([wrong.opened, right.opened], [1, 2], 'the one that answered comes first');
  } finally {
    await ui.close();
    Object.defineProperty(g.navigator, 'serial', { value: serial, configurable: true });
    g.state.settings = was;
  }
});
