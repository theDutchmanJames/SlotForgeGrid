// SlotForge Grid: two USB devices with the same USB numbers (the PC-Unit's FTDI chip is in many cables; two oXigen dongles). The real app with a
// stand-in for the list of ports: first a device that says nothing, then the virtual Control Unit or dongle made to look like a real one.
// - the device in use connects by itself, although the wrong one comes first; the page says connected
// - Disconnect, then the Connect button of the page: straight to the port where it answered
// - two devices that say nothing: the page says that both were tried
// Off-screen only: NODE_OPTIONS="--require <worktree>/tools/qa/offscreen.cjs" SF_NO_AUTO_BACKUP=1 node tools/node-ts.cts --electron
// tools/qa/usb-ports-electron.cts. Screenshots go to SF_QA_OUT (else .tmp-test/usb-ports-shots).
const { app } = require('electron'),
  fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const out = process.env.SF_QA_OUT || path.resolve(__dirname, '../../.tmp-test/usb-ports-shots');
fs.mkdirSync(out, { recursive: true });
app.setPath('appData', path.resolve(__dirname, '../../.tmp-test/usb-ports-' + process.pid));
app.disableHardwareAcceleration();
let done = false;
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
setTimeout(() => app.exit(2), 180000).unref();
app.on('browser-window-created', (_: Electron.Event, win: Electron.BrowserWindow) =>
  win.webContents.on('did-finish-load', async () => {
    if (done || !win.webContents.getURL().endsWith('index.html')) return;
    done = true;
    const run = (code: string) => win.webContents.executeJavaScript('(async()=>{' + code + '})()');
    const shot = async (name: string) => {
      await wait(300);
      fs.writeFileSync(path.join(out, name + '.png'), (await win.webContents.capturePage()).toPNG());
    };
    const until = async (code: string, ms = 30000) => {
      const end = Date.now() + ms;
      while (Date.now() < end) {
        if (await run(code)) return true;
        await wait(200);
      }
      return false;
    };
    try {
      win.setMinimumSize(0, 0);
      win.setContentSize(1440, 1000);
      await wait(800);
      await run(`
        window.qaErrors=[];addEventListener('error',e=>qaErrors.push(e.message));addEventListener('unhandledrejection',e=>qaErrors.push(String(e.reason)));
        window.qaPorts = [];
        navigator.serial.getPorts = async () => qaPorts;
        // a port with these USB numbers: with a virtual device behind it, or one that says nothing
        window.qaPort = (vid, pid, sim) => {
          const p = sim ? sim.asPort() : { setSignals: async () => {}, close: async () => {} }, open = p.open;
          p.virtual = false; p.opened = 0;
          p.getInfo = () => ({ usbVendorId: vid, usbProductId: pid });
          p.open = async o => { p.opened++; if (open) return open(o); p.readable = new ReadableStream(); p.writable = new WritableStream(); };
          return p;
        };
        await api.add('tracks', { name: 'Club track', lanes: 2, length: 14 });
        await api.setSettings({ setupGuide: 'skipped' }); state.settings = await api.getSettings();`);
      for (const [id, key, vid, pid, sim, connect, says] of [
        [
          'carrera',
          'cuDevice',
          0x0403,
          0x6001,
          `CarreraSim.createSim({ version: '5339', cars: [] })`,
          '[data-cu-connect] [data-cu-c="connect"]',
          'no Carrera Control Unit answered'
        ],
        [
          'oxigen',
          'oxDevice',
          0x1fee,
          0x0002,
          `OxigenSim.createSim({ cars: [{ id: 1 }] })`,
          '[data-ox-connect] [data-ox-c="connect"]',
          'did not answer the version question'
        ]
      ] as const) {
        const opened = () => run(`return qaPorts.map(p => p.opened);`);
        await run(`
          await setTimingHw('${id}');
          await api.setSettings({ ${key}: { vid: ${vid}, pid: ${pid} } }); state.settings = await api.getSettings();
          qaPorts = [qaPort(${vid}, ${pid}), qaPort(${vid}, ${pid}, ${sim})];
          state.tab = 'settings'; state.settingsSub = 'hardware'; state.hwSub = '${id}'; await render();`);
        assert.equal(await run(`return await Devices.get('${id}').autoConnect();`), true, id + ': connects by itself, on the second port');
        assert.deepEqual(await opened(), [1, 1], id + ': the wrong one was tried once');
        await wait(500);
        await shot(id + '-1-connected');
        assert(/Connected|is connected/.test(await run(`return document.body.textContent;`)), id + ': the page says connected');
        // Disconnect, then the device's own Connect
        await run(`await Devices.get('${id}').close(); await render();`);
        assert.equal(await run(`return await Devices.get('${id}').connect(true);`), true, id + ': Connect');
        assert.deepEqual(await opened(), [1, 2], id + ': straight to the port where it answered');
        await run(`await Devices.get('${id}').close();`);
        // two that say nothing
        await run(`qaPorts = [qaPort(${vid}, ${pid}), qaPort(${vid}, ${pid})]; await render();`);
        assert.equal(await run(`return await Devices.get('${id}').connect(true);`), false, id + ': none of them');
        assert.deepEqual(await opened(), [1, 1], id + ': both were tried');
        assert(
          await until(`return document.body.textContent.includes('Grid tried 2 USB devices of the same kind');`, 3000),
          id + ': the page says so'
        );
        assert((await run(`return document.body.textContent;`)).includes(says), id + ': and why');
        assert(await run(`return !!document.querySelector('${connect}');`), id + ': Connect is still there');
        await shot(id + '-2-none');
      }
      assert.deepEqual(await run('return qaErrors;'), [], 'no errors in the window');
      console.log('USB PORTS PASSED');
      app.exit(0);
    } catch (e) {
      console.error(e);
      try {
        await shot('failure');
        console.error('window errors:', await run('return window.qaErrors||[];'));
      } catch {
        /* the window may be gone */
      }
      app.exit(1);
    }
  })
);
require('../../main');
