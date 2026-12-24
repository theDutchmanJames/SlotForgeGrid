// Deterministic, isolated preview races. Use the production engine/formatter for
// stateful options instead of maintaining a second set of display rules.
const WidgetPreviewLib = (function (root: any) {
  // any: the page's global object (window, or globalThis in Node): the engine and the other modules are read from it and WidgetPreview is set on it
  const dep = (file: string, name: string) => (typeof module !== 'undefined' ? require!('./' + file + '.js') : root[name]);
  const TYPES = new Set(
    dep('widgets', 'Widgets')
      .REGISTRY.filter((d: SF.WidgetKind) => !d.button)
      .map((d: SF.WidgetKind) => d.type)
  );
  // Only the fixed scenario keys below are cached. Saved designs/assets are
  // applied to a fresh view on every render, never retained by these engines.
  const scenarios = new Map();
  // (2.4.0, SlotForgeRestyle.md "Try It") scenario 'play' is a sample race that moves: o.lanes cars (1 to PLAY_MAX), o.t ms of race time, o.moment
  // ('lights', 'racing', 'yellow', 'red', 'pit', 'finished'). It is built again for every frame (a few hundred crossings), never cached.
  const PLAY_MAX = 20; // (SlotForge Grid: the Layout Editor tries a layout with up to 20 cars, LayoutTry.lanesOf)
  function context(scenario = 'race', o: SF.PreviewPlay = {}) {
    const n = scenario === 'play' ? Math.max(1, Math.min(PLAY_MAX, Math.round(Number(o.lanes) || 4))) : 8,
      playing = scenario === 'play',
      moment = o.moment || 'racing',
      T = Math.max(0, Number(o.t) || 0);
    const E = dep('engine', 'RaceEngine'),
      En = dep('endurance', 'Endurance'),
      D = dep('damage', 'Damage');
    const names = ['James', 'Bjornie', 'Maria', 'Sam', 'Alex', 'Kim', 'Lee', 'Robin'];
    // (car 9 on: the eight names again with a number, "James 2", so every car of a big sample race has a name of its own)
    const nameOf = (lane: number) => names[lane % 8] + (lane >= 8 ? ' ' + (Math.floor(lane / 8) + 1) : '');
    const entries = Array.from({ length: n }, (_, lane) => nameOf(lane)).map((name, lane) => ({
      lane,
      driverId: 'preview-' + lane,
      driverName: scenario === 'long' ? 'Alexandria van den Berg-Richardson' : name,
      nickname: name + ' Racer',
      callsign: 'P' + (lane + 1),
      carName: scenario === 'long' ? 'ScaleAuto Corvette C7.R Limited Championship Edition' : 'GT3 car ' + (lane + 1),
      carMake: 'Car make',
      flag: ['nl', 'de', 'gb', 'us'][lane % 4],
      tyre: ['S', 'M', 'H', 'SS', 'INT', 'W'][lane % 6],
      participant: 'preview-' + lane,
      teamId: 'team-' + lane,
      teamName: 'Team ' + name,
      raceClass: lane % 2 ? 'prototype' : 'gt3',
      className: lane % 2 ? 'Prototype' : 'GT3',
      roster: [
        { id: 'preview-' + lane, name, nickname: name + ' Racer', callsign: 'P' + (lane + 1) },
        { id: 'relief-' + lane, name: names[(lane + 1) % 8], nickname: 'Relief ' + (lane + 1), callsign: 'R' + (lane + 1) }
      ]
    }));
    const eng = E.createRace({
      type: scenario === 'laps' ? 'race' : 'timed',
      laps: 65,
      duration: 60,
      firstLap: 'count',
      minLap: 100,
      endRule: 'all',
      trackLength: 20,
      endurance: En.clean({ sessionType: 'endurance', swapEvery: 30, swapWarn: 1, swapGrace: 30 }),
      damage: D.clean({ ...D.defaults(), failuresOn: true, failFrom: 100, failTo: 100 }),
      rnd: () => 0.999999,
      fuel: { on: true, tank: 300, perLap: 2, rate: 2, pitHold: 2000, empty: 'warn' },
      tyrewear: dep('tyrewear', 'TyreWear').clean({ setsMode: 'car' }),
      pushsave: dep('pushsave', 'PushSave').clean(dep('pushsave', 'PushSave').defaults()),
      weather: dep('weather', 'Wx').clean({}, 42),
      penalty: { on: true, perPoint: 5 },
      safetycar: dep('safetycar', 'SafetyCar').clean({ target: 15 }),
      classPoints: [25, 18, 15],
      pitControl: { mode: 'manual', seconds: 30 },
      multiclass: dep('multiclass', 'MultiClass').clean({
        display: 'overall',
        classes: [
          { id: 'gt3', name: 'GT3', color: '#63b9db', points: [25, 18, 15] },
          { id: 'prototype', name: 'Prototype', color: '#c6a5f0', points: [25, 18, 15] }
        ]
      }),
      entries,
      // (SlotForge Grid, phase 7) the ghost widgets: a Beat the Ghost race with the Carrera ghost car 7 at 10.150 s a lap, taught at level 6;
      // the track has laps of it at level 9 (ghost speed level: the advice is Good)
      ...(scenario === 'ghost'
        ? {
            virtualRivals: [
              dep('virtualrival', 'VirtualRival').ghostEntry({
                format: 'beat',
                lapMs: 10150,
                drive: 'cu',
                id: 6,
                safe: 8,
                level: 6,
                learned: [{ level: 9, laps: Array.from({ length: 8 }, () => 9460), n: 8, at: '' }]
              })
            ]
          }
        : {})
    });
    eng.start(0);
    const history = scenario === 'history';
    // (phase 7) the ghost car's laps from the Control Unit (a little slow: the race's hint); the drivers are measured by them
    if (scenario === 'ghost' && eng.ghostLap) for (let k = 0; k <= 7; k++) eng.ghostLap(k * 10490, k ? 10490 : undefined);
    if (playing) {
      // every car laps at its own pace with a little wobble; the lane in the pits loses its time there
      const at = [];
      for (let lane = 0; lane < n; lane++) {
        let t = 0;
        for (let lap = 1; lap < 400; lap++) {
          t += 9800 + lane * 137 + Math.round(Math.sin(lap * 1.7 + lane * 2.1) * 260);
          if (t > T || moment === 'lights') break; // (the lights are still counting: nobody has a lap yet)
          at.push([t, lane]);
        }
      }
      at.sort((a, b) => a[0] - b[0]).forEach(([t, lane]) => eng.cross(lane, t));
    } else
      for (let lap = 1; lap <= (history ? 90 : 5); lap++)
        for (let lane = 0; lane < 8; lane++)
          eng.cross(lane, lap * (10000 + lane * 73) + (history ? Math.round(Math.sin(lap * 2.4 + lane) * 160) : 0));
    eng.cars.forEach((car: SF.Car, lane: number) => {
      car.bop = [-20, 0, 15][lane % 3];
      if (lane % 4 && !playing) eng.addDamage(lane, [0, 3, 9, 10][lane % 4], history ? 949000 : 60000);
    });
    // (SlotForge Grid, O11) what the oXigen controllers report about the drivers: the trigger now, the last lap's mean and its trace; one car
    // flat out, one lifting, one standing (0)
    if (scenario === 'driverdata') eng.logEvent('oxigen-p2p', -1, 1000, { mode: 'kers', field: 80, secs: 3 });
    if (scenario === 'driverdata') {
      const DSm = dep('devicestats', 'DeviceStats');
      eng.cars.forEach((car: SF.Car, lane: number) => {
        car.dev = { kind: 'oxigen', link: 'on', ago: 0, low: false, kers: [0, 65, 100, 30][lane % 4], ...(lane % 4 ? {} : { push: 2 }) };
        car.thr = [100, 85, 40, 0, 95, 70, 100, 55][lane % 8];
        if (DSm)
          for (let k = 0; k < 3; k++)
            DSm.lap(
              car,
              Array.from({ length: 40 }, (_, i) => {
                const f = i / 39;
                return f > 0.18 && f < 0.25
                  ? 20 + lane * 3
                  : f > 0.42 && f < 0.5
                    ? 35 + k * 10
                    : f > 0.72 && f < 0.8
                      ? 12 + lane
                      : 127 - ((i + lane) % 5) * 2;
              }),
              { lap: k, ms: 7400 + lane * 60 - k * 40 }
            );
      });
    }
    // (SlotForge Grid) the oXigen race rules: lanes locked under yellow, the track power at 90 %, the pit limit, push-to-pass; a car pushing,
    // one in the pit lane, one with a slow-down penalty, one off the track
    if (scenario === 'oxrules') {
      eng.logEvent('oxigen-autocall', -1, 1000, { on: true, ms: 2000 });
      eng.logEvent('oxigen-pitlimit', -1, 1000, { pct: 35 });
      eng.logEvent('oxigen-p2p', -1, 1000, { mode: 'button', field: 95 });
      eng.logEvent('oxigen-power', -1, 30000, { pct: 90, lap: 3 });
      eng.logEvent('oxigen-lanelock', -1, 40000, { locked: true, why: 'yellow' });
      eng.cars.forEach((car: SF.Car, lane: number) => {
        car.dev = {
          kind: 'oxigen',
          link: 'on',
          ago: 0,
          low: false,
          track: lane % 4 === 3 ? 'off' : 'on',
          ...(lane % 4 === 3 ? { off: 3 } : {}),
          ...(lane % 4 === 1 ? { pit: true } : {}),
          ...(lane % 4 === 0 ? { push: 4 } : {}),
          pushes: 4 - (lane % 4)
        };
        if (lane % 4 === 2) car.ruleSlow = { src: 'penalty', pct: 80, left: 2 };
      });
    }
    // (oXigen speed effects) what car control sends each car, for the Speed Limit widgets: BoP through the top speed, a Rookie, a car set by hand
    const CCm = dep('carcontrol', 'CarControl');
    if (CCm) {
      const o = CCm.options({ carControl: 'on', ccLevels: 'on' }, { via: 'both', room: 6, maxHinder: 15, who: 'both' });
      eng.cars.forEach((car: SF.Car, lane: number) => {
        if (lane === 3) car.ccLevel = { key: 'rookie', name: 'Rookie', pct: 75, min: 0 };
        if (lane === 5) car.ccManual = { max: 60, brake: 70 };
        car.ccLimit = CCm.settingsOf(car, o);
      });
    }
    // (SlotForge Grid, phase 7) the pace car out under a yellow flag
    if (scenario === 'ghost' && eng.ghostLap) {
      eng.cars.forEach((car: SF.Car) => {
        car.dev = { kind: 'carrera', fuel: 11 };
      });
      eng.logEvent('cu-pace-car', -1, 40500, { out: true, flag: 'yellow', phase: 'running' });
      [41200, 52400, 63600, 74800].forEach(cuMs => eng.logEvent('cu-pace', -1, cuMs, { address: 8, cuMs }));
    }
    // (SlotForge Grid, phase 7; 1.1.2) sector times from three Check Lanes (four sectors a lap) for the sector widgets: the laps of the cars,
    // a little different each lap; car 3 missed a Check Lane on its last lap (two sectors without a time); the lap being driven is in sector 3
    const St = dep('sectortimes', 'SectorTimes');
    if (St && !playing) {
      const tr = St.createTracker({ count: 4 });
      for (let lane = 0; lane < n; lane++) {
        const lapMs = 10000 + lane * 73;
        for (let lap = 0; lap <= 5; lap++) {
          const t = lap * lapMs,
            s1 = 2400 + lane * 31 + ((lap * 7 + lane) % 5) * 23,
            s2 = 2700 + lane * 23 + ((lap * 3 + lane * 2) % 4) * 29,
            s3 = 2300 + lane * 17 + ((lap * 5 + lane) % 3) * 31;
          tr.cross(lane, 1, t);
          tr.cross(lane, 2, t + s1);
          if (lap === 5) {
            tr.cross(lane, 3, t + s1 + s2);
            break;
          }
          if (!(lane === 2 && lap === 4)) tr.cross(lane, 3, t + s1 + s2);
          tr.cross(lane, 4, t + s1 + s2 + s3);
        }
      }
      const at = history ? 950000 : scenario === 'swap-soon' ? 1770000 : scenario === 'swap-due' ? 1812000 : 83000;
      eng.cars.forEach((car: SF.Car, lane: number) => {
        const sp = tr.car(lane);
        if (sp) car.splits = { ...sp, run: sp.run ? { k: sp.run.k, at: at - 1500 - lane * 140 } : null };
      });
    }
    // (Scalextric Pro) the speed trap of the Slotcar Speed widget
    eng.cars.forEach((car: SF.Car, lane: number) => {
      if (car.laps.length) car.trap = { last: 2 - lane * 0.04, best: 2.1 - lane * 0.04, sum: 2 - lane * 0.04, n: 1 };
    });
    const now = playing ? T : history ? 950000 : scenario === 'swap-soon' ? 1770000 : scenario === 'swap-due' ? 1812000 : 83000;
    if (playing) {
      if (moment === 'yellow') eng.setFlag('yellow', Math.max(0, T - 1));
      if (moment === 'red') eng.setFlag('red', Math.max(0, T - 1));
      if (moment === 'pit') {
        eng.pitSensor(0, true, Math.max(0, T - 2500));
        eng.block(0, Math.max(0, T - 2500));
      }
      if (moment === 'finished') eng.stop(T);
    }
    if (scenario === 'rows') {
      eng.cars[2].blockAt = 78000;
      eng.cars[3].pending = [{ name: 'Stop and go', seconds: 5 }];
      eng.cars[4].retired = true;
    }
    if (scenario === 'warning')
      eng.cars.forEach((c: SF.Car) => {
        c.fuel = 12;
        c.twLife = 9;
      });
    if (scenario === 'pit') {
      eng.cars.forEach((_c: SF.Car, i: number) => {
        eng.pitSensor(i, true, 78000);
        eng.block(i, 78000);
      });
    }
    if (scenario === 'red') eng.setFlag('red', 80000);
    if (scenario === 'finished') eng.stop(80000);
    if (!playing) {
      eng.giveFailure(1, 0, history ? 949000 : 60000);
      eng.giveFailure(2, 1, history ? 949000 : 60000);
    }
    eng.tick(now);
    const heat = {
      idx: 1,
      count: 3,
      before: entries.map((e, i) => [e.participant, 95000 + i * 1000, 95000 + i * 1000]),
      by: 'points',
      breakLeft: 90,
      list: Array.from({ length: 3 }, (_, i) => ({
        name: 'Heat ' + (i + 1),
        drivers: entries.map(e => ({ lane: e.lane, name: e.driverName })),
        rows: i === 0 ? entries.map((e, j) => ({ pos: j + 1, name: e.driverName, points: 10 - j, laps: 10 })) : []
      }))
    };
    return (typeof module !== 'undefined' ? require!('./liveshare.js') : LiveShare).makeShared({
      eng,
      now,
      phase: playing
        ? ({ lights: 'countdown', red: 'paused', finished: 'finished' } as Record<string, string>)[moment] || 'running'
        : scenario === 'finished'
          ? 'finished'
          : scenario === 'red'
            ? 'paused'
            : 'running',
      lights: playing && moment === 'lights' ? 1 + (Math.floor(T / 800) % 5) : 3,
      setup: { sessionType: scenario === 'laps' ? 'race' : 'timed', laps: 65, duration: 60 },
      layout: { widgets: [] },
      track: { name: 'Preview circuit', targetLap: 10.5, length: 20, lanes: n, laneModifier: 'none', scale: '1:32' },
      heat,
      base: { personal: new Map(entries.map((e, i) => [e.driverId, 9800 + i * 73])), track: 9500, trackName: 'James' },
      flash: new Map(),
      bestBy: new Map(),
      bestAll: 10000,
      bestAllName: 'James',
      champ: { on: true, list: [25, 18, 15, 12, 10, 8, 6, 4], done: entries.map((e, i) => [e.driverId, 30 - i]) }
    });
  }
  function state(w: any = {}, options: SF.PreviewOptions = {}) {
    // any: a widget, or a preview's copy of one with its preview context and scenario (read as they are)
    const requested = options.scenario || w.previewScenario;
    const scenario = [
      'race',
      'laps',
      'rows',
      'history',
      'long',
      'warning',
      'pit',
      'red',
      'finished',
      'swap-soon',
      'swap-due',
      'ghost',
      'oxrules',
      'driverdata'
    ].includes(requested)
      ? requested
      : ['racelaps', 'lap', 'lapstogo', 'distance', 'distleft', 'info'].includes(w.type)
        ? 'laps'
        : w.type === 'leaderboard'
          ? 'rows'
          : w.type === 'swapsignal'
            ? 'swap-due'
            : w.type === 'swaptimer'
              ? ['race', 'swap-soon', 'swap-due'][(w.lane || 0) % 3]
              : ['lastlap', 'racechart'].includes(w.type)
                ? 'history'
                : ['ghostcar', 'ghostfield', 'ghostdelta'].includes(w.type)
                  ? 'ghost'
                  : ['oxrules', 'oxpush', 'oxcar'].includes(w.type)
                    ? 'oxrules'
                    : ['throttles', 'throttle', 'kersall', 'kers'].includes(w.type)
                      ? 'driverdata'
                      : 'race';
    // (2.4.0) a sample race that moves (play) comes in ready, through the options or the editor's preview context
    const played = options.play || (w.previewContext && w.previewContext.play);
    if (!played && !scenarios.has(scenario)) scenarios.set(scenario, context(scenario));
    const base = played || scenarios.get(scenario),
      assets = w.previewContext || {},
      layout = options.layout || assets.layout || w.previewLayout || base.layout;
    const S = {
      ...base,
      ...assets,
      ...options,
      preview: true,
      layout,
      now: base.now + (options.offset || 0),
      laneColorsOf: (lane: number) => {
        const lc = layout.laneColors?.[lane] || {};
        return { bg: lc.bg || '', color: lc.text || '' };
      }
    };
    // A layout preview needs an explicit track and matching sample lanes; eight
    // synthetic lanes would otherwise force a two-lane imported circuit back to the oval.
    if (
      w.type === 'racechart' &&
      assets.chartPreviewTrack &&
      (S.chartDesigns || []).find((d: SF.ChartDesign) => d.id === w.opt?.chartDesign)?.style === 'track'
    ) {
      S.track = assets.chartPreviewTrack;
      S.eng = { ...S.eng, cars: S.eng.cars.filter((c: SF.Car) => c.lane < Number(S.track.lanes)), rivals: [] };
    }
    if (w.type === 'tokenclock')
      S.tokens = dep('tokens', 'Tokens').view({
        ends: Array.from({ length: 8 }, (_, i) => S.now + (i % 3 === 2 ? 45000 : 600000 + i * 60000)),
        warnMs: 60000
      });
    if (w.type === 'nextheat') S.phase = 'between';
    // Optional transient state belongs to the preview host, never to saved options.
    const flag = w.previewState;
    return flag
      ? {
          ...S,
          phase: flag === 'red' ? 'paused' : flag === 'yellow' ? 'running' : flag,
          eng: { ...S.eng, flag: ['red', 'yellow'].includes(flag) ? flag : S.eng.flag }
        }
      : S;
  }
  function content(w: any, options?: SF.PreviewOptions) {
    // any: a widget, or a preview's copy of one with its preview context and scenario (read as they are)
    if (!TYPES.has(w.type)) return null;
    return dep('timing', 'Timing').content({ ...w, lane: w.lane ?? 0 }, state(w, options));
  }
  function values(scope: string, scenario = 'race', lane = 0) {
    const S = state({}, { scenario }),
      T = dep('timing', 'Timing'),
      v = T.composeValues(S, scope === 'lane' ? S.carByLane(lane) : null, S.now);
    if (scenario === 'missing') Object.keys(v).forEach(k => (v[k] = null));
    return v;
  }
  // (2.4.0, "Try It") the sample race at a moment: the shared state the widgets read, and a line for the bar (lap and clock)
  function play(o: SF.PreviewPlay = {}) {
    const S = context('play', o),
      lead = Math.max(0, ...S.eng.cars.map((c: SF.Car) => c.laps.length)),
      sec = Math.floor((Number(o.t) || 0) / 1000);
    return { shared: S, lap: lead, clock: `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}` };
  }
  const api = { TYPES, context, state, content, values, play };
  root.WidgetPreview = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var WidgetPreview: typeof WidgetPreviewLib;
