'use strict';
// Carrera Connect (docs/previews/carrera-connect-and-join.html 1A): one question (the USB cable or Bluetooth, kept as cuOptions.link), then
// one Connect that finds the Control Unit by itself and proves it by its version reply: the cable through the port of the PC-Unit's chip
// (the main process picks the one port, serial-pick.ts), Bluetooth through the AppConnect scan. The card says looking, connected (firmware and
// link) or nothing found with a checklist, Try again and Choose it myself. Here on the virtual Control Unit, over both links.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createSim } = require('../renderer/carrerasim.js');
const B = require('../renderer/carrerable.js');

type Rec = Record<string, any>; // any: the page globals and stand-ins the tests set and read

const g = globalThis as Rec;
g.state = { settings: {} };
g.api = {
  setSettings: async (patch: Rec) => {
    g.state.settings = { ...g.state.settings, ...patch };
    return g.state.settings;
  }
};
const ui = require('../renderer/carreraui.js');

test('the card asks how the Control Unit is connected; the cable is the default', () => {
  const html = ui.connectHtml({ guide: true });
  assert.match(html, /Connect your Control Unit/);
  assert.match(html, /How is the Control Unit connected to this computer\?/);
  assert.match(html, /value="cable" data-cu-c="link" checked/);
  assert.match(html, /USB cable[\s\S]*PC-Unit 30349[\s\S]*Bluetooth[\s\S]*AppConnect 30369 · close the Carrera app on your phone first/);
  assert.match(html, /No track at hand: a virtual one/);
});

test('the cable: Connect asks for the PC-Unit chip only, opens the one port and proves it by the version', async () => {
  const sim = createSim({ version: '5327', cars: [] });
  const asked: Rec[] = [];
  try {
    const ok = await ui.findConnect({
      pick: async (usb: Rec) => {
        asked.push(usb);
        return { port: sim.asPort(2), name: 'COM5' };
      }
    });
    assert.equal(ok, true);
    assert.deepEqual(asked, [{ vendorId: 0x0403 }], 'the PC-Unit chip (FTDI)');
    assert.equal(ui.link.version, '5327');
    assert.match(ui.connectHtml(), /Connected: Control Unit, firmware 3.27 · PC-Unit/);
    assert.deepEqual(g.state.settings.cuDevice, { vid: 0x0403, pid: 0x6001 }, 'remembered: it connects by itself next time');
  } finally {
    await ui.close();
  }
});

test('nothing found: the checklist, Try again and Choose it myself; a port that is no Control Unit is not one', async () => {
  assert.equal(await ui.findConnect({ pick: async () => null }), false);
  let html = ui.connectHtml();
  assert.match(html, /No Control Unit found on the USB ports\./);
  assert.match(html, /PC-Unit&#39;s USB plug/);
  assert.match(html, /Try again/);
  assert.match(html, /Choose it myself \(the list of ports\)/);
  // an FTDI port where nothing answers
  const sim = createSim({ cars: [] });
  sim.setBootloader(true);
  assert.equal(await ui.findConnect({ pick: async () => ({ port: sim.asPort(2), name: 'COM9' }) }), false);
  html = ui.connectHtml();
  assert.match(html, /No Control Unit found/);
  assert.match(html, /no Carrera Control Unit answered|not with a Control Unit version/);
});

test('Bluetooth: the question is kept, Connect scans for AppConnect and connects; nothing found says the Bluetooth checklist', async () => {
  await ui.setLink('ble');
  assert.equal(g.state.settings.cuOptions.link, 'ble');
  const sim = createSim({ version: '5327', transport: 'ble', cars: [] });
  const dev = B.fakeDevice(sim);
  try {
    const ok = await ui.findConnect({ bluetooth: { requestDevice: async () => dev } });
    assert.equal(ok, true);
    assert.match(ui.connectHtml(), /Connected: Control Unit, firmware 3.27 · AppConnect/);
  } finally {
    await ui.close();
  }
  const none = await ui.findConnect({
    bluetooth: {
      requestDevice: async () => {
        throw Object.assign(new Error('User cancelled'), { name: 'NotFoundError' });
      }
    }
  });
  assert.equal(none, false);
  const html = ui.connectHtml();
  assert.match(html, /No Control Unit found over Bluetooth\./);
  assert.match(html, /Close the Carrera app on your phone: only one device can talk to it\./);
  assert.match(html, /Bluetooth is on for this computer\./);
  await ui.setLink('cable');
});

test("what the Control Unit does for a race (facts): its own fuel by default, Grid's when chosen; the race drops a short lap", () => {
  const was = g.state.settings;
  g.state.settings = { ...was, cuOptions: undefined };
  const DF = require('../renderer/devicefacts.js'),
    f = { ...DF.DEFAULTS, ...ui.def.facts() };
  assert.deepEqual([f.pit, f.minLap, f.fuel], ['lane', false, 'device']);
  g.state.settings = { ...was, cuOptions: { fuelSource: 'slotforge' } };
  assert.equal(ui.def.facts().fuel, 'grid');
  g.state.settings = was;
});

// ---- two devices with the same USB numbers (the PC-Unit's FTDI chip is in many cables) ----
// a USB port with the PC-Unit's numbers: a Control Unit (sim), a device that says nothing, or one that another program uses
function usb(sim?: Rec | null, inUse = false) {
  const p: Rec = sim ? sim.asPort(2) : { close: async () => {} },
    open = p.open;
  p.virtual = false;
  p.opened = 0;
  p.getInfo = () => ({ usbVendorId: 0x0403, usbProductId: 0x6001 });
  p.open = async (o: unknown) => {
    p.opened++;
    if (inUse) throw new Error('Failed to open serial port.');
    if (open) return open(o);
    p.readable = new ReadableStream();
    p.writable = new WritableStream();
  };
  return p;
}
const pause = (ms: number) => new Promise(r => setTimeout(r, ms));

test('two devices with the USB numbers of the PC-Unit: Grid goes on to the next one until a Control Unit answers', async () => {
  const was = g.state.settings;
  let ports: Rec[] = [];
  Object.defineProperty(g.navigator, 'serial', { value: { getPorts: async () => ports }, configurable: true });
  g.Hardware = { ...require('../renderer/hardware.js'), timingChosen: () => 'carrera' };
  g.state.settings = { timingHw: 'carrera', cuDevice: { vid: 0x0403, pid: 0x6001 } };
  const sim = createSim({ version: '5327', cars: [] });
  const wrong = usb(),
    right = usb(sim);
  try {
    // at start, by itself: the wrong one comes first in the list
    ports = [wrong, right];
    assert.equal(await ui.autoConnect(), true, 'the second one is the Control Unit');
    assert.deepEqual([wrong.opened, right.opened], [1, 1]);
    assert.equal(ui.link.error, '');
    // Connect after Disconnect: the port where it answered comes first
    await ui.close();
    assert.equal(await ui.connect(), true);
    assert.deepEqual([wrong.opened, right.opened], [1, 2], 'the wrong one is left alone');
    // unplugged and plugged in again (a new port): found again by itself, before the one that never answered
    const again = usb(sim);
    ports = [wrong, again];
    await right.close();
    const end = Date.now() + 12000;
    while (!(ui.link.connected && again.opened) && Date.now() < end) await pause(20);
    assert.equal(ui.link.connected, true, 'connected again');
    assert.deepEqual([wrong.opened, again.opened], [1, 1]);
    await ui.close();
    // Disconnect while the ports are tried: no further one is opened
    const silent = usb(),
      later = usb(sim);
    ports = [silent, later];
    const busy = ui.connect();
    while (!silent.opened) await pause(5);
    await ui.close();
    assert.equal(await busy, false);
    assert.equal(later.opened, 0, 'the person disconnected');
    // none of them: the card says that all were tried
    ports = [usb(), usb(null, true)];
    assert.equal(await ui.connect(), false);
    assert.match(ui.link.error, /no Carrera Control Unit answered/);
    assert.match(
      ui.link.error,
      /Grid tried 2 USB devices of the same kind, and none answered as the Control Unit\. Another program may be using one of them\./
    );
  } finally {
    await ui.close();
    Object.defineProperty(g.navigator, 'serial', { value: undefined, configurable: true });
    delete g.Hardware;
    g.state.settings = was;
  }
});
