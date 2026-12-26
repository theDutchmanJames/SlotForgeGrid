// SlotForge Grid: the recorded voices in the real app, muted, in a race on each virtual system (SF_QA_SYSTEM = oxigen, carrera or arcpro).
// Checks: the race is called by the voice that comes with the app, by car number; every recording plays to its end; the voice of the computer
// says nothing; the start does not wait for a sound that never comes; no error in the window.
const { app } = require('electron'),
  path = require('node:path'),
  assert = require('node:assert/strict');
const system = process.env.SF_QA_SYSTEM || 'oxigen',
  voice = process.env.SF_QA_VOICE || 'heart';
app.setPath('appData', path.resolve(__dirname, '../../.tmp-test/recorded-voices-' + system + '-' + process.pid));
app.disableHardwareAcceleration();
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
setTimeout(() => app.exit(2), 150000).unref();
let done = false;
const CARS: Record<string, number[]> = { oxigen: [1, 4, 12, 39], carrera: [1, 3, 5], arcpro: [1, 2, 3, 4] };
const CONNECT: Record<string, string> = {
  oxigen: `await oxOpen(OxigenSim.createSim({ cars: [{ id: 1, lapMs: 3200, noise: 60 }, { id: 4, lapMs: 3300, noise: 60 }, { id: 12, lapMs: 3400, noise: 60 }, { id: 39, lapMs: 3500, noise: 60 }] }).asPort(), 'Virtual oXigen dongle', true);`,
  carrera: `document.querySelector('[data-cu-c="virtual"]').click();`,
  arcpro: `document.querySelector('[data-arc-c="virtual"]').click();`
};
app.on('browser-window-created', (_: Electron.Event, win: Electron.BrowserWindow) => {
  win.webContents.setAudioMuted(true);
  win.webContents.on('did-finish-load', async () => {
    if (done || !win.webContents.getURL().endsWith('index.html')) return;
    done = true;
    const run = (code: string) => win.webContents.executeJavaScript('(async()=>{' + code + '})()');
    const until = async (code: string, ms = 10000) => {
      for (let t = 0; t < ms; t += 200) {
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
        window.qaErrors = []; addEventListener('error', e => qaErrors.push(e.message)); addEventListener('unhandledrejection', e => qaErrors.push(String(e.reason)));
        window.qaPlayed = []; window.qaSpoken = [];
        const A = window.Audio;
        window.Audio = function (url) { const a = new A(url), x = { blob: String(url).startsWith('blob:'), ended: false, failed: false, seconds: 0 }; qaPlayed.push(x);
          a.addEventListener('ended', () => { x.ended = true; x.seconds = a.duration; }); a.addEventListener('error', () => (x.failed = true)); return a; };
        const say = speechSynthesis.speak.bind(speechSynthesis); speechSynthesis.speak = u => { qaSpoken.push(u.text); say(u); };
        window.qaDrivers = []; for (const n of ['Anna', 'Ben', 'Cleo', 'Dirk']) qaDrivers.push(await api.add('drivers', { name: n }));
        window.qaTrack = await api.add('tracks', { name: 'Club track', lanes: 2, length: 14 });
        await setTimingHw('${system}');
        await api.setSettings({ setupGuide: { v: SetupWizard.VERSION, step: 2, trackId: qaTrack.id } });
        state.settings = await api.getSettings(); state.tab = 'home'; await render();`);
      await wait(800);
      await run(CONNECT[system]);
      assert(await until(`return Devices.get('${system}').connected();`), system + ' connects');
      if (system === 'carrera')
        await run(
          `CarreraUi.sim.setCars([{ address: 1, lapMs: 5200, noise: 60 }, { address: 3, lapMs: 5400, noise: 60 }, { address: 5, lapMs: 5600, noise: 60 }]);`
        );
      const link = JSON.stringify(Object.fromEntries(CARS[system].map((n, i) => [n, i]))),
        saved = { oxigen: 'oxControllers', carrera: 'cuAddresses', arcpro: 'arcCars' }[system];
      await run(`
        window.qaSet = await api.add('audiosets', { ...Sound.normalize(Sound.defaultSet()), name: 'QA', voice: 'recorded:${voice}' });
        window.qaSetup = await api.add('racesetups', { ...SetupWizard.setupRecord(state.schema, qaTrack.id), name: 'Club race', laps: 6, audioSet: qaSet.id });
        await api.setSettings({ setupGuide: 'skipped', lastSetupId: qaSetup.id, ${saved}: Object.fromEntries(Object.entries(${link}).map(([n, i]) => [n, { driverId: qaDrivers[i].id }])) });
        state.settings = await api.getSettings(); state.tab = 'home'; homeLists = null; await render();`);
      assert(
        await until(`return !!document.getElementById('start') && !document.getElementById('start').disabled;`),
        'Start race is ready'
      );
      await wait(1200);
      await run(`document.getElementById('start').click();`);
      assert(await until(`return typeof live !== 'undefined' && !!live && state.tab === 'race';`, 15000), 'the race opened');
      const cars = await run(`return live.engine().cars.map(c => c.lane + 1);`);
      await run(`live.actions.start();`);
      // (Carrera waits for Go at all red)
      for (let t = 0; t < 60 && (await run(`return live.phase;`)) !== 'running'; t++) {
        await run(`const b = document.querySelector('#rcbar [data-rc="start"]'); if (b && /^go/i.test(b.innerText.trim())) b.click();`);
        await wait(1000);
      }
      assert.equal(await run(`return live.phase;`), 'running', 'the race starts');
      await until(`return live.phase !== 'running' || live.engine().status === 'finished';`, 50000);
      await wait(5000);
      const r = await run(
        `return { played: qaPlayed, spoken: qaSpoken, errors: qaErrors, log: Sound.state.log.slice(), laps: live ? live.engine().cars.map(c => c.laps.length) : [] };`
      );
      console.log(JSON.stringify({ system, voice, cars, laps: r.laps, played: r.played.length, spoken: r.spoken, errors: r.errors }));
      console.log(r.log.join('\n'));
      const rec = r.played.filter((p: { blob: boolean }) => p.blob);
      assert(rec.length >= 6, 'recorded calls were played: ' + rec.length);
      assert(
        rec.every((p: { failed: boolean }) => !p.failed),
        'none failed'
      );
      assert(
        rec.filter((p: { ended: boolean }) => p.ended).length >= rec.length - 3,
        'they play to their end (a more urgent call may cut one off)'
      );
      assert.deepEqual(r.spoken, [], 'the voice of the computer says nothing');
      assert.deepEqual(r.errors, []);
      app.exit(0);
    } catch (e) {
      console.error((e as Error).stack || e);
      app.exit(1);
    }
  });
});
require('../../main');
