// SlotForge Digital: the real app with the virtual oXigen dongle and the virtual Carrera Control Unit. For each: its page in App Settings ›
// Timing Hardware draws, the virtual device connects and the page says so, it can be the timing hardware in use, and it disconnects; the window
// reports no error. Screenshots go to the folder given as SF_QA_OUT (else .tmp-test/digital-devices-shots).
const { app } = require('electron'),
  fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const out = process.env.SF_QA_OUT || path.resolve(__dirname, '../../.tmp-test/digital-devices-shots');
fs.mkdirSync(out, { recursive: true });
app.setPath('appData', path.resolve(__dirname, '../../.tmp-test/digital-devices-' + process.pid));
app.disableHardwareAcceleration();
let done = false;
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
setTimeout(() => app.exit(2), 120000).unref();
app.on('browser-window-created', (_: Electron.Event, win: Electron.BrowserWindow) =>
  win.webContents.on('did-finish-load', async () => {
    if (done || !win.webContents.getURL().endsWith('index.html')) return;
    done = true;
    const run = (code: string) => win.webContents.executeJavaScript('(async()=>{' + code + '})()');
    const shot = async (name: string) => {
      await wait(200);
      fs.writeFileSync(path.join(out, name + '.png'), (await win.webContents.capturePage()).toPNG());
    };
    try {
      win.setMinimumSize(0, 0);
      win.setContentSize(1440, 1000);
      await wait(800);
      await run(
        `window.qaErrors=[];addEventListener('error',e=>qaErrors.push(e.message));addEventListener('unhandledrejection',e=>qaErrors.push(String(e.reason)));window.ck=(v,m)=>{if(!v)throw Error(m)};`
      );
      assert.deepEqual(await run(`return Hardware.TIMING.map(t=>t[0]);`), ['none', 'oxigen', 'carrera'], 'both devices registered');
      await run(`state.tab='settings';state.settingsSub='hardware';state.hwSub='overview';await render();`);
      await shot('overview');
      assert(await run(`return ['oxigen','carrera'].every(id=>!!document.querySelector('[data-hd-use="'+id+'"]'));`), 'a card for each device');
      for (const id of ['oxigen', 'carrera']) {
        await run(`state.hwSub='${id}';await render();`);
        await shot(id + '-page');
        const ok = await run(`return await Devices.get('${id}').useVirtual();`);
        assert(ok, id + ': the virtual device connects');
        await wait(2500);
        assert(await run(`return Devices.get('${id}').connected();`), id + ': connected');
        await run(`await setTimingHw('${id}');state.hwSub='${id}';await render();`);
        await wait(1500);
        await shot(id + '-connected');
        assert.equal(await run(`return Hardware.timingChosen(state.settings);`), id, id + ': in use');
        const chip = await run(`return HomeStats.timing(Devices.chipContext(state.settings));`);
        assert.equal(chip.state, 'on', id + ': the status chip is green');
        await run(`await Devices.get('${id}').close();`);
        await wait(800);
        assert(!(await run(`return Devices.get('${id}').connected();`)), id + ': disconnected');
      }
      await run(`await setTimingHw('none');`);
      assert.deepEqual(await run('return qaErrors;'), [], 'no errors in the window');
      console.log('DIGITAL DEVICES PASSED: both pages draw, both virtual devices connect, are in use, show green and disconnect; no window errors.');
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
