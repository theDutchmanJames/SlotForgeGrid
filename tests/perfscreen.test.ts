// 1.60.0: the Performance line on screen: the folder Performance in App Settings > General (the switch, the report, Copy report) and the line under the buttons of the race screen,
// against a stand-in for the app window (the frames come from a timer here, and the figures of the core of the app from a made-up answer).
const vm = require('vm'),
  fs = require('fs'),
  path = require('path');
const R = path.join(__dirname, '..') + '/';
const schema = require(R + 'schema.js');
let fails = 0;
process.on('unhandledRejection', (e: unknown) => {
  console.log('UNHANDLED:', (e as Error).stack || (e as Error).message);
  process.exit(1);
});
/** a stand-in for a page element (mk): what the app set on it; any other member reads as a function that gives another stand-in */
interface FakeEl extends SF.ScreenTestElement {
  /** (mk() starts with it) */
  disabled: boolean;
  /** (set by the test: whether the element is on the page) */
  isConnected?: boolean;
  parentElement: { classList?: { toggle(): void }; getClientRects?: () => object[] };
}
const mk = (): FakeEl =>
  new Proxy(
    {
      innerHTML: '',
      style: {},
      dataset: {},
      hidden: false,
      value: '',
      checked: false,
      disabled: false,
      parentElement: { classList: { toggle() {} } },
      classList: { add() {}, remove() {}, toggle() {} }
    },
    {
      get: (t, k) => (k in t ? (t as unknown as Record<string | symbol, unknown>)[k] : k === 'parentElement' ? mk() : () => mk()),
      set: (t, k, v) => {
        (t as unknown as Record<string | symbol, unknown>)[k] = v;
        return true;
      }
    }
  );
const els: Record<string, FakeEl> = {};
const copied: string[] = [];
const iv = new Set(),
  raf: { calls: number; cancelled: number; last: ((t: number) => void) | null } = { calls: 0, cancelled: 0, last: null }; // (the timers that are running, and the frames the page asked for)
/** what the app gives a PerformanceObserver: it is called with the entries the browser saw */
type PerfObserverCallback = (list: { getEntries(): unknown[] }) => void;
class PO {
  // (TypeScript: the fields the methods set, type-only; typed later)
  declare static last: PO;
  declare static all: PO[];
  declare static supportedEntryTypes?: string[];
  declare cb: PerfObserverCallback;
  declare disconnected: boolean;
  declare observed: any; // any: test fake (what the app passed to observe: entryTypes for the long tasks or type for the frames, read by the tests without checks)
  constructor(cb: PerfObserverCallback) {
    PO.last = this;
    (PO.all = PO.all || []).push(this);
    this.cb = cb;
    this.observed = null;
    this.disconnected = false;
  }
  observe(o: object) {
    this.observed = o;
  }
  disconnect() {
    this.disconnected = true;
  }
} // (the observer of long tasks)
const keyListeners = new Set();
const document: any = { // any: test fake (the page's document, with the members the app uses; a test adds and takes away getElementsByTagName)
  addEventListener(t: string, f: unknown) {
    if (t === 'keydown') keyListeners.add(f);
  },
  removeEventListener(t: string, f: unknown) {
    if (t === 'keydown') keyListeners.delete(f);
  },
  querySelector: () => mk(),
  querySelectorAll: () => [mk(), mk(), mk()],
  getElementById: (id: string) => els[id] || (els[id] = mk()),
  documentElement: { dataset: {}, style: { setProperty() {} } },
  body: { contains: () => true },
  createElement: () => mk()
};
const store: Record<string, Record<string, unknown>[]> = {
  tracks: [
    { id: 't1', name: 'Living room', lanes: 2 },
    { id: 't4', name: 'Big track', lanes: 4 }
  ],
  drivers: [
    { id: 'd1', name: 'Alex', nickname: 'Speedy', flag: 'NL' },
    { id: 'd2', name: 'Sam' },
    { id: 'd3', name: 'Kim' },
    { id: 'd4', name: 'Lee' }
  ],
  slotcars: [1, 2, 3, 4].map(i => ({ id: 'c' + i, brand: 'Car' + i, ...(i === 1 ? { tyreCompound: 'S' } : {}) })),
  racesetups: [],
  weathersystems: [],
  fuelrules: [{ id: 'f1', name: 'Standard', tank: 100, perLap: 2, rate: 10, empty: 'retire' }],
  layouts: [],
  rowdesigns: [],
  sessions: [],
  laps: []
};
const saved = [],
  added = [],
  updated = [];
const sent: SF.ScreenTestSent<any, any> = { stat: null, dyn: null, n: 0, last: null, log: [], gaps: 0 }, // any: wire data (the static part as the app shares it, parsed JSON); any: wire data (the merged state, parsed JSON)
  cbs: SF.ScreenTestListeners = { stat: [], dyn: [], cmd: [] },
  cmds = []; // what the race window shares with other windows (as plain text, like the real link)
// like the app does: the messages of the race window are put together into the whole state (sent.dyn), which a window that opens late is given; sent.last is the last message as it was sent
const merge = (state: unknown, m: unknown) => vm.runInContext('LiveShare', ctx).applyDynamic(state, m);
const api: SF.X5FakeApi = { // the app interface: a test adds and takes away members, and every call is wrapped below
  liveStatic: (s: unknown) => {
    sent.stat = JSON.parse(JSON.stringify(structuredClone(s)));
    sent.dyn = null;
    sent.last = null;
  },
  livePush: (d: unknown) => {
    const m: unknown = JSON.parse(JSON.stringify(structuredClone(d)));
    sent.last = m;
    sent.log.push(m);
    sent.n++;
    const r = merge(sent.dyn, m);
    if (r.ok) {
      if (!r.stale) sent.dyn = r.state;
    } else {
      sent.dyn = null;
      sent.gaps++;
    }
  },
  liveGet: async () => JSON.parse(JSON.stringify({ stat: sent.stat, dyn: sent.dyn })),
  onLive: (f: (m: unknown) => void) => {
    cbs.dyn.push(f);
    return () => {};
  },
  onLiveStatic: (f: (m: unknown) => void) => {
    cbs.stat.push(f);
    return () => {};
  },
  liveOpen: async () => ({ second: true }),
  liveCommand: (c: unknown) => {
    cmds.push(c);
    cbs.cmd.forEach((f) => (f)(JSON.parse(JSON.stringify(c))));
  },
  onCommand: (f: (m: unknown) => void) => {
    cbs.cmd.push(f);
    return () => {
      cbs.cmd = cbs.cmd.filter((x) => x !== f);
    };
  },
  schema: async () => schema,
  getSettings: async () => ({ theme: 'dark', rules: 'Be kind. No bumping.' }),
  setSettings: async (p: object) => ({ ...(ctx.__ready ? vm.runInContext('state.settings', ctx) : {}), ...p }),
  dbPath: async () => 'x',
  list: async (e: string) => JSON.parse(JSON.stringify(store[e] || [])),
  customFields: async () => [],
  linkedLaps: async () => 0,
  saveSession: async (s: unknown, l: unknown) => {
    saved.push([s, l]);
  },
  add: async (e: string, rec: unknown) => {
    added.push([e, rec]);
    return {};
  },
  update: async (e: string, id: string, rec: unknown) => {
    updated.push([e, id, rec]);
    return {};
  },
  remove: async () => {}
};
// the app reports a screen that could not be drawn with console.error: that is a failed test (unless the test expects it)
const appConsole = {
  ...console,
  expected: false,
  seen: 0,
  error: (...a: unknown[]) => {
    if (appConsole.expected) {
      appConsole.seen++;
      return;
    }
    console.log(
      'FAIL the app reported an error: ' +
        a
          .map(x => (x && (x as Error).stack) || x)
          .join(' ')
          .slice(0, 300)
    );
    fails++;
  }
};
// the real app passes everything through Electron's structured clone, which refuses a function ("An object could not be cloned"): every call of the app interface is checked the same way here
for (const k of Object.keys(api)) {
  const f = api[k];
  if (typeof f === 'function')
    api[k] = (...x: unknown[]) => {
      x.forEach(v => {
        if (typeof v !== 'function') structuredClone(v);
      });
      return f(...x);
    };
}
const ctx = vm.createContext({
  document,
  api,
  console: appConsole,
  Intl,
  URL,
  Image: function () {},
  confirm: () => true,
  alert() {},
  setTimeout,
  clearTimeout,
  setInterval: (f: () => void, ms: number) => {
    const id = setInterval(f, ms);
    iv.add(id);
    return id;
  },
  clearInterval: (id: ReturnType<typeof setInterval>) => {
    iv.delete(id);
    clearInterval(id);
  },
  performance,
  requestAnimationFrame: (f: (t: number) => void) => {
    raf.calls++;
    raf.last = f;
    return setTimeout(() => f(performance.now()), 16);
  },
  cancelAnimationFrame: (id: ReturnType<typeof setTimeout>) => {
    raf.cancelled++;
    clearTimeout(id);
  },
  PerformanceObserver: PO,
  navigator: {
    clipboard: {
      writeText: async (t: string) => {
        copied.push(t);
      }
    }
  }
});
ctx.__ready = true;
ctx.window = ctx;
ctx.innerWidth = 1280;
ctx.innerHeight = 720;
ctx.devicePixelRatio = 1;
let quietN = 0;
ctx.Quiet = { skipped: () => (quietN += 50) };
ctx.addEventListener = () => {};
ctx.removeEventListener = () => {};
for (const f of require('./renderer-scripts.cjs').expand([
  'listnum.js',
  'bop.js',
  'weather.js',
  'tyretemperature.js',
  'tyrewear.js',
  'safetycar.js',
  'pushsave.js',
  'racelimit.js',
  'endurance.js',
  'failures.js',
  'damage.js',
  'multiclass.js',
  'virtualrival.js',
  'engine.js',
  'heats.js',
  'rotation.js',
  'championship.js',
  'champpoints.js',
  'season.js',
  'tokens.js',
  'speed.js',
  'distance.js',
  'stats.js',
  'homestats.js',
  'carstats.js',
  'viewset.js',
  'picture.js',
  'uiscale.js',
  'depth.js',
  'theme.js',
  'banner.js',
  'icons.js',
  'delta.js',
  'avatars.js',
  'picmemo.js',
  'weatherwidgets.js',
  'tyrewidgets.js',
  'pacewidgets.js',
  'boardorder.js',
  'strategywidgets.js',
  'pitwidgets.js',
  'allinone.js',
  'chartextras.js',
  'chartwidgets.js',
  'widgets.js',
  'frame.js',
  'widgetthemes.js',
  'laphighlights.js',
  'widgetview.js',
  'backdrop.js',
  'audiocalls.js',
  'announcer.js',
  'sound.js',
  'timing.js',
  'rows.js',
  'richtext.js',
  'canvas.js',
  'liveshare.js',
  'widgetpreview.js',
  'review.js',
  'adjustpad.js',
  'adjustui.js',
  'dirfolder.js',
  'penaltyui.js',
  'rotationwords.js',
  'championshipwords.js',
  'rotationdrag.js',
  'padui.js',
  'livegrid.js',
  'homegrid.js',
  'drivergrid.js',
  'homecards.js',
  'liveview.js',
  'setupwords.js',
  'systemwords.js',
  'formui.js',
  'railform.js',
  'temperatureeditor.js',
  'database.js',
  'landing.js',
  'perf.js',
  'perfui.js',
  'race.js',
  'undo.js',
  'editordata.js',
  'editor.js',
  'charteditor.js',
  'tokenui.js',
  'bopui.js',
  'damageui.js',
  'weatherui.js',
  'tyreui.js',
  'pushsaveui.js',
  'virtualrivalui.js',
  'rotationui.js',
  'championshipui.js',
  'audiostudio.js',
  'audioedit.js',
  'widgetbuilder.js',
  'transferui.js',
  'themeui.js',
  'hardware.js',
  'trackmate.js',
  'hardwareui.js',
  'dsui.js',
  'app.js'
]))
  vm.runInContext(fs.readFileSync(R + 'renderer/' + f, 'utf8'), ctx, { filename: f });
const run = <T = unknown>(s: string): T => vm.runInContext(s, ctx),
  E = (id: string): FakeEl => document.getElementById(id);
const say = (m: string, c: unknown) => {
  console.log((c ? 'ok   ' : 'FAIL ') + m);
  if (!c) fails++;
};
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
const until = async (cond: () => boolean, ms = 8000) => {
  for (let t = 0; t < ms && !cond(); t += 25) await wait(25);
};
const key = (k: string) => run<{ key(e: object): void }>('live').key({ key: k, target: { matches: () => false }, preventDefault() {} });
const phase = () => run<string>('live.phase');
const rows = (...ids: number[]) => ids.map(i => ({ driverId: 'd' + i, carId: 'c' + i }));

(async () => {
  await wait(50);
  run('state.autoFinalize = true');
  const P = () => vm.runInContext('PerfUI', ctx);
  store.safetycarsystems = [];
  store.penaltysystems = [{ id: 'p1', name: 'Points', timeRule: 'every', everyPoints: 5, everySeconds: 5 }];
  const setup = {
    id: 's-pf',
    name: 'Perf race',
    sessionType: 'race',
    laps: 100,
    layout: '',
    lightsMin: 0,
    lightsMax: 0,
    fuelRules: 'f1',
    penaltySystem: 'p1',
    endRule: 'all',
    pitHold: 0.1
  };
  const place = (el: FakeEl) => {
    el.isConnected = true;
    el.parentElement = { getClientRects: () => [{}] };
    return el;
  };
  // like the real page: when the page is drawn again the old elements are gone from it (disconnected) and new ones are made
  const fresh = () => {
    for (const id of ['perfout', 'perfline', 'perfcopy', 'perfmsg', 'perfswitch'])
      if (els[id]) {
        els[id].isConnected = false;
        delete els[id];
      }
  };

  // ---------- App Settings > General > Performance ----------
  run("state.settings = { theme: 'dark' }; state.tab = 'settings'; state.settingsSub = 'general'");
  await run('render()');
  await wait(30);
  {
    const h = E('settingsbox').innerHTML,
      fg = h.slice(h.indexOf('data-folder="general:performance"'));
    say(
      'the General page has the folder Performance, between Pictures and Updates (2.4.0, Settings Hub: Database storage is on Backups and storage)',
      h.includes('data-folder="general:performance"') &&
        h.indexOf('data-folder="general:pictures"') < h.indexOf('data-folder="general:performance"') &&
        h.indexOf('data-folder="general:performance"') < h.indexOf('data-folder="general:updates"') &&
        !h.includes('data-folder="general:data"')
    );
    say(
      '...with the switch for the line on the race screen (off to begin with), the report, and the Copy report button',
      /<input id="perfswitch" type="checkbox">/.test(fg) &&
        fg.includes('Show the Performance line on the race screen') &&
        fg.includes('id="perfout"') &&
        fg.includes('id="perfcopy"') &&
        fg.includes('Copy report')
    );
    say(
      '...and a hint that says what the line shows and that nothing is measured while it is off',
      fg.includes('Nothing is measured while it is off.') &&
        fg.includes('whether the window is drawn by the graphics card or by the processor')
    );
  }
  {
    await E('perfswitch').onchange({ target: { checked: true } });
    await wait(20);
    say(
      'the switch is saved as a setting (perfLine), and the page is not drawn again for it (the report goes on)',
      run('state.settings.perfLine') === true && P().watching() === 1
    );
    await E('perfswitch').onchange({ target: { checked: false } });
    await wait(20);
    say('...and switched off again', run('state.settings.perfLine') === false);
    run('state.settings.perfLine = true');
    fresh();
    await run('render()');
    await wait(30);
    say('a saved switch is drawn as ticked', /<input id="perfswitch" type="checkbox" checked>/.test(E('settingsbox').innerHTML));
    run('state.settings.perfLine = false');
  }

  // the report: shown in the box while the folder is open, with the figures of the core of the app, and copied
  {
    api.perfStats = async () => ({
      at: 1,
      metrics: [
        { type: 'Tab', cpu: 14.2, memMB: 300 },
        { type: 'GPU', cpu: 6.5, memMB: 100 },
        { type: 'Browser', cpu: 3.1, memMB: 100 }
      ],
      gpuStatus: { gpu_compositing: 'disabled_software', rasterization: 'disabled_software' },
      gpuDevice: 'V3D 7.1',
      display: { width: 1920, height: 1080, scale: 1, count: 1 },
      session: 'wayland',
      os: { platform: 'linux', arch: 'arm64', model: 'Raspberry Pi 5 Model B', cpus: 4, memoryMB: 8192, freeMB: 5000, load: [1, 1, 1] },
      thermal: { tempC: 62.5, mhz: 2400, maxMhz: 2400 },
      versions: { app: '1.60.0' },
      lag: { max10: 14, max60: 40, all: 90 },
      save: { writes: 3, lastMs: 3, maxMs: 9, failed: 0 }
    });
    fresh();
    run("state.tab = 'home'");
    run("state.tab = 'settings'");
    await run('render()');
    place(E('perfout'));
    await wait(1300);
    const t = E('perfout').textContent;
    say(
      'the report is written in the box within a second, with the figures of the core of the app',
      typeof t === 'string' &&
        t.startsWith('SlotForge Digital 1.60.0: performance report') &&
        t.includes('Raspberry Pi 5 Model B') &&
        t.includes('window drawn by SOFTWARE') &&
        t.includes('CPU of the app (% of one core): total 24')
    );
    say('...it is only measured while somebody looks: one watcher while the box is there', P().watching() === 1);
    await E('perfcopy').onclick();
    await wait(30);
    say(
      'Copy report puts the report on the clipboard and says so',
      copied.length === 1 &&
        copied[0].startsWith('SlotForge Digital 1.60.0') &&
        E('perfmsg').textContent === 'Copied. Paste it in a message.'
    );
    ctx.navigator.clipboard.writeText = async () => {
      throw new Error('no');
    };
    await E('perfcopy').onclick();
    await wait(30);
    say('...and when the clipboard is not allowed it says how to copy by hand', E('perfmsg').textContent.startsWith('Could not copy'));
    fresh();
    await wait(1200);
    say('when the page is drawn again (the box is gone), the old report stops looking', P().watching() === 0);
    run("state.tab = 'home'");
    run("state.tab = 'settings'");
    await run('render()');
    const po = place(E('perfout'));
    po.parentElement = { getClientRects: () => [] };
    await wait(1200);
    say('a report in a folder that is closed is not watched (nothing is measured for it)', P().watching() === 0);
    po.parentElement = { getClientRects: () => [{}] };
    await wait(1200);
    say('...and is watched when the folder is opened', P().watching() === 1);
    fresh();
    await wait(1200);
  }
  {
    api.perfStats = async () => {
      throw new Error('gone');
    };
    fresh();
    run("state.tab = 'home'");
    run("state.tab = 'settings'");
    await run('render()');
    place(E('perfout'));
    await wait(1300);
    say(
      'when the core of the app does not answer the report still comes, with the window figures and the way to say it',
      E('perfout').textContent.includes('The core of the app did not answer') && E('perfout').textContent.includes('Frames:')
    );
    fresh();
    await wait(1200);
    delete api.perfStats;
  }

  // ---------- the line on the race screen ----------
  const openRace = async (extra: object = {}) => {
    run(`state.speed=40; state.race=${JSON.stringify({ setup, track: store.tracks[1], rows: rows(1, 2), ...extra })}; state.tab='race'`);
    await run('render()');
  };
  run("state.settings = { theme: 'dark' }");
  fresh();
  await openRace();
  place(E('perfline'));
  await wait(100);
  say(
    'the line is not there when the switch is off: nothing is watched, nothing is timed, no stop function',
    P().watching() === 0 && run('typeof live.perfStop') === 'undefined' && P().monitor().snapshot().updateAvg === null
  );
  run('state.settings.perfLine = true');
  run('live.shown()');
  await wait(50);
  say(
    'switched on, the line is made when the race screen is shown again, and one thing is watched',
    run('typeof live.perfStop') === 'function' && P().watching() === 1
  );
  api.perfStats = async () => ({
    metrics: [
      { type: 'Tab', cpu: 14.2 },
      { type: 'GPU', cpu: 6.5 },
      { type: 'Browser', cpu: 3.1 }
    ],
    lag: { max10: 14 },
    save: { writes: 3, lastMs: 3.4 }
  });
  run('live.perfStop()');
  run('live.perfStop = null');
  run('live.shown()');
  place(E('perfline'));
  await wait(1400);
  {
    const t = E('perfline').textContent;
    say(
      'after a second the line says the frames a second and the CPU of the app (and the stalls of the core, and the race save)',
      E('perfline').hidden === false &&
        /\d+ frames\/s|measuring/.test(t) &&
        t.includes('app CPU 24% (window 14, graphics 7, core 3)') &&
        t.includes('core stalled up to 14 ms') &&
        t.includes('race save 3.4 ms')
    );
    say(
      '...with the time of a screen update (measured in the race screen while it is watched)',
      P().monitor().snapshot().updateAvg !== null && /screen update [0-9.]+ ms/.test(t) && P().monitor().snapshot().updateAvg < 50
    );
  }
  run('state.settings.perfLine = false');
  run('live.shown()');
  say(
    'switched off again: the line is hidden and nothing is watched any more',
    E('perfline').hidden === true && P().watching() === 0 && run('live.perfStop') === null
  );
  run('state.settings.perfLine = true');
  run('live.shown()');
  say('...and on again', P().watching() === 1);
  fresh();
  await openRace({ rows: rows(1, 2, 3) });
  place(E('perfline'));
  await wait(100);
  say(
    'a new race takes the old line away first (one watcher, not two) and makes its own',
    P().watching() === 1 && run('typeof live.perfStop') === 'function'
  );
  say(
    '...and the figures about the race screen are given to the report (name, widgets, lanes)',
    P().race && P().race().name === 'Perf race' && P().race().widgets > 0 && P().race().lanes >= 2
  );
  run('live.perfStop()');
  run('live.perfStop = null');
  say('stopping the line stops the watching', P().watching() === 0);
  say(
    'the Performance line on the race screen is in the page of the race (hidden to begin with)',
    fs.readFileSync(R + 'renderer/race.js', 'utf8').includes('<p id="perfline" class="muted perfline" hidden')
  );
  // a line that is not on the screen (the race is parked behind another tab) measures nothing
  {
    run('live.shown()');
    const el = place(E('perfline'));
    el.parentElement = { getClientRects: () => [] };
    await wait(1200);
    say('a line whose race screen is parked behind another tab is not watched', P().watching() === 0);
    el.parentElement = { getClientRects: () => [{}] };
    await wait(1200);
    say('...and is watched again when the race screen is back', P().watching() === 1);
    run('live.perfStop()');
  }

  // ---------- the watching itself, the timers, and the edges (found by breaking the code on purpose) ----------
  api.perfStats = async () => ({ metrics: [{ type: 'Tab', cpu: 10 }], lag: { max10: 3 }, save: { writes: 1, lastMs: 2 } });
  {
    P().watch()(); // (a clean start: what was measured before is forgotten)
    say(
      'nothing is watched now, and so a time that is told is not kept',
      P().watching() === 0 && P().active() === false && (P().noteUpdate(7), P().monitor().snapshot().updateAvg === null)
    );
    P().monitor().long(300, performance.now());
    const u1 = P().watch(),
      u2 = P().watch();
    say('a new watching starts clean: what was measured before is forgotten', P().monitor().snapshot().longCount === 0);
    say(
      '...two watchers are two, with one observer of long tasks (long tasks only)',
      P().watching() === 2 && !!PO.last && PO.last.observed && PO.last.observed.entryTypes[0] === 'longtask' && P().active() === true
    );
    PO.last.cb({ getEntries: () => [{ duration: 120, startTime: performance.now() - 120 }] });
    say(
      '...a long task the observer tells about is counted',
      P().monitor().snapshot().longCount === 1 && P().monitor().snapshot().longMax === 120
    );
    P().noteUpdate(7);
    say('...a time told while watched is kept', P().monitor().snapshot().updateAvg === 7);
    await wait(200);
    say('...the writes the page left out are taken from the guard (quiet.js) with every frame', P().monitor().snapshot().skipped > 0);
    const c0 = raf.cancelled,
      obs = PO.last;
    u1();
    u1();
    say(
      '...stopping one watcher twice counts once (one is left)',
      P().watching() === 1 && obs.disconnected === false && raf.cancelled === c0
    );
    u2();
    say(
      '...the last one stopped: the frame that was asked for is cancelled and the observer is let go',
      P().watching() === 0 && raf.cancelled === c0 + 1 && obs.disconnected === true && P().active() === false
    );
    const c1 = raf.calls;
    raf.last!(performance.now());
    say('...and a frame that still comes does not ask for the next one', raf.calls === c1);
    const u3 = P().watch();
    say('...a new watcher starts again from nothing', P().watching() === 1 && PO.last !== obs);
    u3();
  }

  {
    const el = place(mk()),
      before = iv.size;
    P().line(el);
    say('the line has one timer and one watcher', iv.size === before + 1 && P().watching() === 1);
    el.isConnected = false;
    await wait(1200);
    say(
      '...an element that is gone from the page stops it by itself (timer cleared, nothing watched, hidden)',
      iv.size === before && P().watching() === 0 && el.hidden === true
    );
    const el2 = place(mk()),
      st = P().line(el2);
    st();
    say(
      '...stopping it takes its timer away, hides it and lets the watching go',
      iv.size === before && el2.hidden === true && P().watching() === 0
    );
    const out = place(mk());
    P().panel({ out, copy: mk(), msg: mk() });
    say('the report has one timer and one watcher', iv.size === before + 1 && P().watching() === 1);
    out.isConnected = false;
    await wait(1200);
    say('...a box that is gone from the page stops it by itself', iv.size === before && P().watching() === 0);
    const out2 = place(mk()),
      pn2 = P().panel({ out: out2 });
    pn2();
    say('...stopping it takes its timer away and lets the watching go', iv.size === before && P().watching() === 0);
    const out3 = place(mk()),
      pn3 = P().panel({ out: out3 });
    out3.parentElement = { getClientRects: () => [] };
    await wait(1200);
    say(
      '...a box in a folder that is closed is let go of but keeps its timer (the folder may open again)',
      P().watching() === 0 && iv.size === before + 1
    );
    pn3();
  }

  {
    const slowCore = () => {
      const k = { inflight: 0, maxIn: 0, calls: 0 };
      api.perfStats = () =>
        new Promise(res => {
          k.calls++;
          k.inflight++;
          k.maxIn = Math.max(k.maxIn, k.inflight);
          setTimeout(() => {
            k.inflight--;
            res({ metrics: [], lag: {}, save: {} });
          }, 2500);
        });
      return k;
    };
    const k1 = slowCore(),
      el = place(mk()),
      stop = P().line(el);
    await wait(3300);
    stop();
    say(
      'the line: a core that answers slowly (2.5 seconds) is not asked again before it answered (never two questions at once)',
      k1.maxIn === 1 && k1.calls === 2
    );
    await wait(2600);
    const k2 = slowCore(),
      out = place(mk()),
      pn = P().panel({ out });
    await wait(3300);
    pn();
    say('...the report too', k2.maxIn === 1 && k2.calls === 2);
    await wait(2600);
  }

  {
    api.perfStats = async () => ({ metrics: [{ type: 'Tab', cpu: 10 }], lag: { max10: 3 }, save: { writes: 1, lastMs: 2 } });
    const out = place(mk()),
      pn = P().panel({ out });
    await wait(150);
    pn();
    const t = out.textContent;
    say(
      'the report tells the window (its size) and the race screen that is open (the name, the widgets, the lanes)',
      t.includes('Window: 1280 x 720') && /Race screen: Perf race, \d+ widgets, \d+ lanes/.test(t)
    );
  }

  // 1.60.3: the look of the page (the depth and the layers of the widgets) is in the report, as the settings have it at that moment
  {
    const look = async (st: string) => {
      run('state.settings = ' + st);
      const out = place(mk()),
        pn = P().panel({ out });
      await wait(150);
      pn();
      return out.textContent;
    };
    let t = await look("{ theme: 'dark' }");
    say(
      'the report has the look of the page: with nothing saved the standard depth (Soft lift) and the layers on',
      t.includes('Look: depth Soft lift (35), widgets on their own layers: on')
    );
    t = await look("{ theme: 'dark', depth: 0, widgetLayers: false }");
    say('...with Flat and the tickbox taken away it says Flat and off', t.includes('Look: depth Flat, widgets on their own layers: off'));
    t = await look("{ theme: 'dark', depth: 75, widgetLayers: true }");
    say('...Thick card with the layers on', t.includes('Look: depth Thick card (75), widgets on their own layers: on'));
    t = await look("{ theme: 'dark', depth: 'banana' }");
    say('...a depth that is not one of the levels is the standard, as the page itself takes it', t.includes('Look: depth Soft lift (35)'));
    t = await look('null');
    say('...a page with no settings (yet) gives no Look line, and no error', !t.includes('Look:') && t.includes('Window:'));
    run("state.settings = { theme: 'dark' }");
  }

  // 1.60.6: the report says whether the big pictures of the widgets go to the page as short links
  {
    const links = async (on: boolean) => {
      run('PicMemo.setLinks(' + on + ')');
      const out = place(mk()),
        pn = P().panel({ out });
      await wait(150);
      pn();
      return out.textContent;
    };
    let t = await links(true);
    say(
      'the report says the big pictures go to the page as short links when that is on',
      /Big pictures in the widgets as short links \(1\.60\.6\): on, \d+ kept, [\d.]+ MB/.test(t)
    );
    t = await links(false);
    say('...and off when it is not', t.includes('short links (1.60.6): off') && !t.includes('kept'));
    {
      const st = run<{ ready?: Record<string, unknown> }>('PicMemo.linkStats()');
      say(
        "1.60.8: the window's figures about the pictures made ready ahead of time reach the report (made, no room, waiting, ms)",
        st.ready && ['made', 'left', 'waiting', 'ms'].every(k => typeof st.ready![k] === 'number')
      );
    }
    run('PicMemo.setLinks(true)');
  }

  {
    run("state.settings = { theme: 'dark', perfLine: true }");
    fresh();
    await openRace();
    place(E('perfline'));
    await wait(50);
    say('a race screen with the switch on has its line (one watcher)', P().watching() === 1);
    const n0 = iv.size;
    run('live.shown()');
    run('live.shown()');
    run('live.shown()');
    say(
      'showing the race screen again does not make another line: still one watcher and one timer',
      P().watching() === 1 && iv.size === n0
    );
    run('live.perfStop()');
    run('live.perfStop = null');
  }

  // ---------- 1.60.1: where the time goes, the marks, the worst of the race ----------
  api.perfStats = async () => ({
    at: 1,
    metrics: [{ type: 'Tab', pid: 11, cpu: 14, memMB: 300 }],
    windows: [{ title: 'SlotForge Timing', pid: 11, visible: true }],
    stalls: [{ at: 1760970000000, ms: 1468 }],
    marks: [{ at: 1760970000500, text: 'Live Race window opened (1460 ms in the core)' }],
    lag: { max10: 3 },
    save: { writes: 1, lastMs: 2 }
  });
  {
    P().watch()(); // a clean start
    say(
      'nobody looks: there are no timers for the parts of an update and for the widgets (nothing is measured)',
      P().phases() === null && P().widgetTimer() === null
    );
    const u = P().watch(),
      p = P().phases(),
      wt = P().widgetTimer();
    say(
      'somebody looks: both are there',
      typeof p === 'function' && !!wt && typeof wt.now === 'function' && typeof wt.add === 'function' && typeof wt.now() === 'number'
    );
    P().noteUpdate(10);
    p('state');
    p('widgets');
    wt.add('clock', 1, 2, 3);
    wt.add('clock', 1, 2, 3);
    const s = P().monitor().snapshot();
    say(
      '...what they are told is in the figures: the parts by name and the widgets with their three times',
      s.parts
        .map((x: { name: string }) => x.name)
        .sort()
        .join() === 'state,widgets' &&
        s.parts.every((x: { avg: number }) => x.avg >= 0) &&
        s.widgets.length === 1 &&
        s.widgets[0].type === 'clock' &&
        s.widgets[0].draw === 2 &&
        s.widgets[0].write === 4 &&
        s.widgets[0].fit === 6 &&
        s.widgets[0].count === 2
    );
    const p2 = P().phases();
    p2('a');
    say(
      '...each timer of phases() counts from its own start (a second one does not add the time of the first)',
      P()
        .monitor()
        .snapshot()
        .parts.some((x: { name: string }) => x.name === 'a')
    );
    u();
    say('...and when the last one stops looking they are gone again', P().phases() === null && P().widgetTimer() === null);
    P().noteUpdate(5);
    say(
      '...a widget told by an old timer after that is still harmless',
      (() => {
        try {
          wt.add('late', 1, 1, 1);
          return true;
        } catch (x) {
          return false;
        }
      })()
    );
  }
  // ---------- 1.60.5: the Delta Timer badges ----------
  {
    P().watch()(); // a clean start
    P().deltaNote('dlaptime', { why: 'first', how: 'roomy', steps: 0 });
    say(
      'nobody looks: a badge that is measured because its widget changed size is not counted (nothing runs)',
      P().monitor().snapshot().delta.length === 0
    );
    const u = P().watch(),
      wt = P().widgetTimer();
    wt.note('dlaptime', { why: 'first', how: 'shrunk', steps: 2, m: { boxW: 59, boxH: 97, w: 62, h: 40, row: true } });
    wt.note('dlaptime', { why: 'skip' });
    P().deltaNote('dlaptime', { why: 'resize' });
    const d = P().monitor().snapshot().delta;
    say(
      'somebody looks: the timer takes a note about a badge, and so does deltaNote (the resize of a widget): counted by type',
      typeof wt.note === 'function' &&
        d.length === 1 &&
        d[0].type === 'dlaptime' &&
        d[0].calls === 2 &&
        d[0].measured === 1 &&
        d[0].skipped === 1 &&
        d[0].resize === 1 &&
        d[0].shrunk === 1
    );
    say(
      '...a note that does not fit (nothing, text) is left out without a fuss',
      (() => {
        try {
          P().deltaNote('x', null);
          P().deltaNote(5, { why: 'first' });
          wt.note(undefined, undefined);
          return P().monitor().snapshot().delta.length === 1;
        } catch (x) {
          return false;
        }
      })()
    );
    u();
  }
  // 1.60.7: a badge that is left alone with the smaller size found before is told as "skip" + "kept"
  {
    const u = P().watch(),
      wt = P().widgetTimer();
    wt.note('dlaptime', { why: 'first', how: 'shrunk', steps: 1, m: { boxW: 59, boxH: 97, w: 62, h: 40, row: true } });
    wt.note('dlaptime', { why: 'skip', how: 'kept' });
    wt.note('dlaptime', { why: 'skip', how: 'kept' });
    const d = P().monitor().snapshot().delta;
    say(
      'the timer passes "kept" on: counted as left alone and as kept',
      d.length === 1 && d[0].calls === 3 && d[0].skipped === 2 && d[0].kept === 2 && d[0].measured === 1
    );
    u();
  }
  {
    const canvas = fs.readFileSync(R + 'renderer/canvas.js', 'utf8'),
      { has } = require('./source.cjs');
    say(
      'canvas.js reports deferred delta resizing',
      has(canvas, "PerfUI.deltaNote?.(n.w.type,{why:'resize'})") &&
        canvas.includes('requestAnimationFrame') &&
        has(canvas, "view().kind(n.w)==='delta'")
    );
  } // (compared without spaces, see source.cjs)

  {
    const u = P().watch();
    P().noteUpdate(1);
    const spin = (ms: number) => {
      const t0 = performance.now();
      while (performance.now() - t0 < ms);
    };
    const p = P().phases();
    spin(40);
    p('first');
    spin(40);
    p('second');
    const pr = P().monitor().snapshot().parts,
      f = pr.find((x: { name: string }) => x.name === 'first'),
      s = pr.find((x: { name: string }) => x.name === 'second');
    say(
      'the time of a part is the time since the call before it (40 ms of waiting, then 40 ms): the first part about 40 ms (not the time since the page started), the second about 40 ms (not 80)',
      !!f && !!s && f.avg >= 40 && f.avg < 70 && s.avg >= 40 && s.avg < 70
    );
    u();
  }

  {
    P().watch()();
    P().mark('Tab: settings');
    P().mark('');
    P().mark(null);
    const m0 = P().monitor().snapshot();
    say(
      'a mark is kept (the nothing and the empty are not)',
      m0.marks.length >= 1 && m0.marks[m0.marks.length - 1].text === 'Tab: settings' && m0.marks.every((x: { text: string }) => x.text)
    );
    P().raceStarted();
    const m1 = P().monitor().snapshot();
    say(
      'a race that starts: a mark "Race started", and the worst figures and the rows begin',
      m1.marks[m1.marks.length - 1].text === 'Race started' && m1.race !== null && m1.race.update === 0 && m1.race.seconds === 0
    );
    say('...the clock time of a mark is the wall clock (about now)', Math.abs(m1.marks[m1.marks.length - 1].at - Date.now()) < 2000);
  }

  // the browser's own account of slow frames (not in every browser)
  {
    PO.supportedEntryTypes = ['longtask', 'long-animation-frame'];
    PO.all = [];
    const u = P().watch(),
      two = PO.all.slice();
    say(
      'where the browser can tell it, a second observer is made for the long animation frames (the other one stays for the long tasks)',
      two.length === 2 && two[0].observed.entryTypes[0] === 'longtask' && two[1].observed.type === 'long-animation-frame'
    );
    two[1].cb({
      getEntries: () => [
        {
          duration: 120,
          startTime: performance.now() - 120,
          renderStart: performance.now() - 50,
          scripts: [{ duration: 60, forcedStyleAndLayoutDuration: 6, sourceFunctionName: 'update', sourceURL: 'file:///x/race.js' }]
        },
        { duration: 'x' },
        null
      ]
    });
    const l = P().monitor().snapshot().loaf;
    say(
      '...a slow frame it tells about is counted with what it says (the rubbish is not)',
      l && l.count === 1 && l.avg === 120 && l.script === 60 && l.forced === 6 && l.top[0].name === 'update race.js'
    );
    u();
    say('...when nobody looks any more both are let go', two[0].disconnected === true && two[1].disconnected === true);
    const u2 = P().watch();
    say('...and a new look makes new ones', PO.all.length === 4 && PO.all[3].disconnected === false);
    u2();
    PO.all = [];
    PO.supportedEntryTypes = ['longtask'];
    const u3 = P().watch();
    say('a browser without that kind of entry gets no second observer', PO.all.length === 1);
    u3();
    delete PO.supportedEntryTypes;
    PO.all = [];
    const u4 = P().watch();
    say('...nor one that does not say what it can', PO.all.length === 1);
    u4();
    PO.supportedEntryTypes = ['longtask', 'long-animation-frame'];
    const OLD = ctx.PerformanceObserver;
    let made = 0;
    ctx.PerformanceObserver = class { declare cb: PerfObserverCallback;
      constructor(cb: PerfObserverCallback) {
        made++;
        this.cb = cb;
      }
      observe(o: { type?: string }) {
        if (o.type === 'long-animation-frame') throw new Error('not here');
      }
      disconnect() {}
    };
    ctx.PerformanceObserver.supportedEntryTypes = ['longtask', 'long-animation-frame'];
    let ok1 = true;
    try {
      const u5 = P().watch();
      u5();
    } catch (x) {
      ok1 = false;
    }
    say('an observer that cannot be started does not break the looking (the long tasks still work)', ok1 && made === 2);
    ctx.PerformanceObserver = OLD;
    delete PO.supportedEntryTypes;
    PO.all = [];
  }

  // the page's own figures for a row of the history: the elements and (where the browser tells it) the memory of the page
  {
    P().watch()();
    P().raceStarted();
    document.getElementsByTagName = () => ({ length: 4321 });
    Object.defineProperty(performance, 'memory', { value: { usedJSHeapSize: 52428800 }, configurable: true });
    const u = P().watch();
    const stop = P().line(place(mk()));
    await wait(1300);
    const h = P().monitor().snapshot().history;
    say(
      '...the page is counted (4321 elements) and the memory of the page is taken from the browser (50 MB)',
      h.length === 1 && h[0].dom === 4321 && h[0].heapMB === 50
    );
    delete (performance as { memory?: unknown }).memory;
    delete document.getElementsByTagName;
    Object.defineProperty(performance, 'memory', { value: {}, configurable: true });
    P().raceStarted();
    const stop0 = P().line(place(mk()));
    await wait(300);
    const h0 = P().monitor().snapshot().history;
    delete (performance as { memory?: unknown }).memory;
    stop0();
    say(
      'a browser that has a memory figure but gives no number in it: the row has no memory of the page (null, not NaN)',
      h0.length === 1 && h0[0].heapMB === null
    );
    say(
      'the line adds a row to the history in a race (the first at once): the CPU of the window from the core, the elements of the page counted (a number), the memory of the page where the browser tells it',
      h.length === 1 &&
        h[0].at <= 2 &&
        h[0].winCpu === 14 &&
        h[0].memMB === 300 &&
        typeof h[0].dom === 'number' &&
        (h[0].heapMB === null || typeof h[0].heapMB === 'number')
    );
    stop();
    u();
  }

  // the box with the report (App Settings > General > Performance) adds the rows of the history too
  {
    P().watch()();
    P().raceStarted();
    const out = place(mk()),
      pn = P().panel({ out });
    await wait(1300); // (a row made at one look is in the report of the next look)
    say(
      'the report box adds a row to the history in a race, and the rows are in the report it shows',
      P().monitor().snapshot().history.length === 1 &&
        /Since the race started, one row every 30 seconds/.test(out.textContent) &&
        /\n {2}0:00 {2}/.test(out.textContent)
    );
    pn();
  }

  // the real race screen: press Start with the line on
  {
    run("state.settings = { theme: 'dark', perfLine: true }");
    fresh();
    await openRace();
    place(E('perfline'));
    await wait(100);
    const marksBefore = P().monitor().snapshot().marks.length;
    key(' ');
    await until(() => phase() === 'running', 3000);
    await wait(700);
    const s = P().monitor().snapshot(),
      names = s.parts.map((x: { name: string }) => x.name);
    say(
      'a race that starts is marked, and its worst figures begin (at the start of the countdown)',
      s.marks.filter((x: { text: string }) => x.text === 'Race started').length >= 1 && s.marks.length > marksBefore && s.race !== null && s.race.seconds >= 0
    );
    const KNOWN = [
      'save point',
      'heat list',
      'announcer',
      'state',
      'widgets',
      'pit buttons',
      'review',
      'lap review',
      'lane buttons',
      'calls',
      'adjust pad',
      'panels',
      'folders',
      'buttons',
      'share',
      'full screen widgets'
    ];
    say(
      'the screen update tells where its time goes: the parts of an update are in the figures (the biggest twelve at most, all of them named parts of the update, the widgets and the state among them)',
      names.length >= 8 &&
        names.length <= 12 &&
        names.every((n: string) => KNOWN.includes(n)) &&
        names.includes('widgets') &&
        names.includes('state') &&
        new Set(names).size === names.length
    );
    say(
      '...and every part is a time (not NaN, not below zero)',
      s.parts.every((x: { avg: number }) => Number.isFinite(x.avg) && x.avg >= 0)
    );
    say(
      '...the widgets are in the figures by type, with a time each, and the types are those of the page',
      s.widgets.length > 0 &&
        s.widgets.every((w: { avg: number; count: number }) => Number.isFinite(w.avg) && w.avg >= 0 && w.count >= 1) &&
        s.widgets.every((w: { type: string }) => run<{ w: { type: string } }[]>('live.nodes').some((n) => n.w.type === w.type))
    );
    say('...and the worst figures of the race count the updates (the longest update is more than nothing)', s.race.update > 0);
    run('state.settings.perfLine = false');
    run('live.shown()');
    await wait(30);
    const p0 = P().monitor().snapshot().parts.length;
    await wait(300);
    say(
      'with the line off nothing is measured any more: no new times for the parts',
      P().monitor().snapshot().parts.length === p0 || P().watching() === 0
    );
    say(
      '...but the worst figures of the race stay for the report',
      P().monitor().snapshot().race !== null && P().monitor().snapshot().race.update > 0
    );
    key('s');
    await until(() => phase() === 'finished' || phase() === 'review', 3000);
  }

  // the tab and the Live Race tab are noted, and the line of the report that says so
  {
    const app = fs.readFileSync(R + 'renderer/app.js', 'utf8'),
      race = fs.readFileSync(R + 'renderer/race.js', 'utf8').replace(/\r\n/g, '\n');
    say(
      'app.js notes the Live Race tab before it opens the window, and every other tab that is chosen',
      require('./source.cjs').has(
        app,
        "if (id === 'live') { if (typeof PerfUI !== 'undefined') PerfUI.mark('Live Race tab pressed'); api.liveOpen(); return; }"
      ) && app.includes('PerfUI.mark(`Tab: ${id}`)')
    );
    say(
      'race.js lets the performance figures start with the race (startCountdown) and times the parts of an update',
      /function startCountdown\(\) \{\n(?:    if \(!\['ready', 'between'\]\.includes\(live\.phase\)\) return;[^\n]*\n)?    if \(!timingReady\(\)\) return;\n    if \(typeof PerfUI !== 'undefined'\) PerfUI\.raceStarted\(\);/.test(
        race
      ) &&
        race.includes('PerfUI.phases()') &&
        race.includes('PerfUI.widgetTimer()')
    );
    say(
      '...and the parts are named in the order of the update (save point, heat list, announcer, state, widgets, pit buttons, review, lap review, lane buttons, calls, adjust pad, panels, folders, buttons, share)',
      [
        'save point',
        'heat list',
        'announcer',
        'state',
        'widgets',
        'pit buttons',
        'review',
        'lap review',
        'lane buttons',
        'calls',
        'adjust pad',
        'panels',
        'folders',
        'buttons',
        'share'
      ]
        .map(n => race.indexOf(`ph('${n}')`))
        .every((v, i, a) => v > 0 && (i === 0 || v > a[i - 1]))
    );
    say(
      '...the full screen view is timed apart, and the widgets of the page are given the timer (the full screen ones are not)',
      race.includes("ph('full screen widgets')") &&
        race.includes('LiveCanvas.paint(live.nodes, S, typeof PerfUI') &&
        race.includes('LiveCanvas.paint(live.fsView.nodes, S);')
    );
  }

  {
    const tags = fs.readFileSync(R + 'renderer/index.html', 'utf8').match(/<script src="[^"]+"><\/script>/g) || [],
      at = (n: string) => tags.findIndex((t: string) => t.includes('"' + n + '"'));
    say(
      'index.html loads perf.js and then perfui.js, before race.js and app.js (the race screen and the settings use them)',
      at('perf.js') > at('webapi.js') &&
        at('perf.js') >= 0 &&
        at('perfui.js') === at('perf.js') + 1 &&
        at('perfui.js') < at('race.js') &&
        at('race.js') < at('app.js')
    );
  }

  console.log(fails ? `\n${fails} FAILED` : '\nPERF SCREEN TESTS PASSED');
  process.exit(fails ? 1 : 0);
})();
