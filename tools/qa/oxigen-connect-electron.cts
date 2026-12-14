// SlotForge Grid, oXigen (docs/previews/oxigen-guide-connect.html, options 1A and 2A): the real app, Connect finds the dongle by itself.
// - the setup guide's Timing hardware step: the card (what to do first, Connect, a virtual one, the hint); a real click on Connect asks Web
//   Serial for the dongle's USB ID (1FEE:0002) and the main process answers by itself (serial-pick.ts): no dongle here, so nothing found (the
//   checklist, Try again, Choose it myself); then a virtual one: connected with the firmware and the controllers that are on, Next: on the track
// - the device page's Connection: Connect, Use the virtual dongle, Choose it myself, the explanation; nothing found; connected
// Off-screen only: NODE_OPTIONS="--require <worktree>/tools/qa/offscreen.cjs" SF_NO_AUTO_BACKUP=1 node tools/node-ts.cts --electron
// tools/qa/oxigen-connect-electron.cts. Screenshots go to SF_QA_OUT (else .tmp-test/oxigen-connect-shots).
const { app } = require('electron'),
  fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const out = process.env.SF_QA_OUT || path.resolve(__dirname, '../../.tmp-test/oxigen-connect-shots');
fs.mkdirSync(out, { recursive: true });
app.setPath('appData', path.resolve(__dirname, '../../.tmp-test/oxigen-connect-' + process.pid));
app.disableHardwareAcceleration();
let done = false;
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
setTimeout(() => app.exit(2), 180000).unref();
app.on('browser-window-created', (_: Electron.Event, win: Electron.BrowserWindow) =>
  win.webContents.on('did-finish-load', async () => {
    if (done || !win.webContents.getURL().endsWith('index.html')) return;
    done = true;
    const run = (code: string, gesture = false) => win.webContents.executeJavaScript('(async()=>{' + code + '})()', gesture);
    const shot = async (name: string) => {
      await wait(300);
      fs.writeFileSync(path.join(out, name + '.png'), (await win.webContents.capturePage()).toPNG());
    };
    const until = async (code: string, ms = 30000) => {
      const end = Date.now() + ms;
      while (Date.now() < end) {
        if (await run(code)) return true;
        await wait(250);
      }
      return false;
    };
    const text = () => run(`return document.body.textContent;`) as Promise<string>;
    try {
      win.setMinimumSize(0, 0);
      win.setContentSize(1440, 1000);
      await wait(800);
      await run(
        `window.qaErrors=[];addEventListener('error',e=>qaErrors.push(e.message));addEventListener('unhandledrejection',e=>qaErrors.push(String(e.reason)));`
      );
      await run(`
        window.qaTrack = await api.add('tracks', { name: 'Club track', lanes: 2, length: 14 });
        await setTimingHw('oxigen');
        await api.setSettings({ setupGuide: { v: SetupWizard.VERSION, step: 2, trackId: qaTrack.id } });
        state.settings = await api.getSettings(); state.tab = 'home'; await render();`);
      await wait(800);
      // ---- 1A: the guide's card, not connected ----
      await shot('1-guide-not-connected');
      assert(await run(`return !!document.querySelector('[data-ox-connect="guide"]');`), 'the guide shows the Connect card');
      let t = await text();
      assert(/Connect your oXigen dongle/.test(t), 'the card title');
      assert(/Plug the blue dongle \(O204b, firmware 4.13 or later\) into a USB port/.test(t), 'step 1');
      assert(/Switch at least one controller on: it talks to the dongle by radio/.test(t), 'step 2');
      assert(/Close the Slot.it software: only one program can use the dongle/.test(t), 'step 3');
      assert(/Grid finds the dongle on the USB ports by itself\. It reconnects by itself next time\./.test(t), 'the hint');
      assert(!/Choose its port|Plug it in, then connect/.test(t), 'no port list and no old title any more');
      assert.equal(await run(`return document.querySelector('.wz-nav [data-wz="next"]').textContent;`), 'Next');
      // a real click on Connect (a user gesture): Web Serial is asked for 1FEE:0002 and the main process answers by itself
      await run(`document.querySelector('[data-ox-c="connect"]').click();`, true);
      assert(await until(`return oxConn.state !== 'looking';`, 20000), 'the search ends by itself (no list was shown)');
      const real = await run(`return Devices.get('oxigen').connected();`);
      if (real) {
        console.log('A real oXigen dongle answered on this computer: connected to it, then disconnected.');
        await shot('1-guide-real-dongle');
        await run(`await oxClose(); oxConn.state = 'idle'; await render();`);
        // (nothing found is then shown with a stand-in that finds nothing)
        await run(`await oxFindConnect({ pick: async () => null });`);
      }
      await wait(400);
      await shot('1-guide-not-found');
      t = await text();
      assert(/No oXigen dongle found on the USB ports\./.test(t), 'nothing found');
      assert(/Is the blue dongle plugged in\? Try another USB port, or without a hub\./.test(t), 'checklist 1');
      assert(/Is the Slot.it software \(or another race program\) still open\? Close it\./.test(t), 'checklist 2');
      assert(/The yellow dongle \(O204a\) is not recommended with oXigen 4: use the blue O204b\./.test(t), 'checklist 3');
      assert(/Try again/.test(t) && /Choose it myself \(the list of ports\)/.test(t), 'Try again, Choose it myself');
      // a virtual one: connected, with the firmware and the controllers that are on
      await run(`document.querySelector('[data-ox-c="virtual"]').click();`);
      assert(await until(`return Devices.get('oxigen').connected();`), 'the virtual dongle connects');
      assert(await until(`return document.querySelectorAll('[data-ox-connect="guide"] .ox-onchips .cu-chip').length >= 2;`, 15000), 'the controllers that are on show');
      await wait(1200);
      await shot('1-guide-connected');
      t = await text();
      assert(/Connected: the virtual oXigen dongle · firmware 4\.\d+/.test(t), 'connected, with the firmware');
      assert(/switched on · the next step names them/.test(t), 'the next step names them');
      assert.equal(await run(`return document.querySelector('.wz-nav [data-wz="next"]').textContent;`), 'Next: on the track');
      // ---- 2A: the device page's Connection ----
      await run(`await oxClose(); oxConn.state = 'idle'; await api.setSettings({ setupGuide: 'skipped' }); state.settings = await api.getSettings(); state.tab='settings'; state.settingsSub='hardware'; state.hwSub='oxigen'; await render();`);
      await wait(800);
      await shot('2-page-not-connected');
      assert(await run(`return !!document.querySelector('[data-ox-connect="page"]');`), 'the page has the Connect row');
      t = await text();
      assert(await run(`return document.querySelector('[data-ox-connect="page"] [data-ox-c="connect"]').textContent === 'Connect';`), 'Connect');
      assert(/Use the virtual dongle/.test(t) && /Choose it myself/.test(t), 'Use the virtual dongle, Choose it myself');
      assert(/Press Connect: Grid finds the dongle by itself\. It is remembered and connects by itself next time\./.test(t), 'step 2 of the explanation');
      assert(!/Find the dongle/.test(t), 'no Find the dongle any more');
      await run(`await oxFindConnect({ pick: async () => null });`);
      await wait(400);
      await shot('2-page-not-found');
      assert(/No oXigen dongle found on the USB ports\./.test(await text()), 'the page: nothing found');
      await run(`document.querySelector('[data-ox-connect="page"] [data-ox-c="virtual"]').click();`);
      assert(await until(`return Devices.get('oxigen').connected();`), 'the page: the virtual dongle connects');
      await wait(1500);
      await shot('2-page-connected');
      assert(await run(`return document.querySelector('[data-ox-connect="page"] [data-ox-c="disconnect"]').textContent === 'Disconnect';`), 'the page: Disconnect');
      assert(/dongle firmware 4\.\d+/.test(await text()), 'the page: the firmware');
      await run(`document.querySelector('[data-ox-c="disconnect"]').click();`);
      assert(await until(`return !Devices.get('oxigen').connected();`), 'the page: disconnected');
      assert.deepEqual(await run('return qaErrors;'), [], 'no errors in the window');
      console.log('OXIGEN CONNECT PASSED' + (real ? ' (a real dongle answered)' : ''));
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
