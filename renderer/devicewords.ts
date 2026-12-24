// SlotForge Grid: what the timing device in use does with a call, the flags and the start, in the same words on every screen (the race setup
// form, Race Control, the Race Director page). docs/previews trackcall-per-device, carrera-track-power and carrera-start-lights (option A of each).
// Pure: words, small pieces of HTML and one decision (callRoute); the screens give it what they know.
// - oXigen: a controller's call button reaches the PC with the controller's ID, so a call can name the car (callRoute 'call': eng.call(i), the
//   call card of Race Control). The dongle slows the cars to the pace speed of the race setup (oxYellowPace) or stops them under yellow; red is PAUSE.
// - Carrera: no call button reaches the PC; SlotForge presses PACE CAR (T1) under yellow, red and a pause, and the Control Unit keeps the power
//   on (Carrera_PC_Protocol.md §5.2, §7; hardware test T6). The Control Unit runs its own start lights; START pressed on it during a race is
//   followed as the race setup says (cuStartKey).
const DeviceWordsLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const esc = (s: unknown) =>
    String(s ?? '').replace(
      /[&<>"']/g,
      c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c]
    );
  /** the timing hardware chosen on this computer ('none': none) */
  const chosen = (settings: SF.Settings | null | undefined): string => (root.Hardware ? root.Hardware.timingChosen(settings) : 'none');
  const DF = (): typeof DeviceFactsLib => root.DeviceFacts || require!('./devicefacts.js');

  // ---- Track Call: where a press of a call button goes ----
  /** o.mode: the setup's trackCallAction; o.named: a call names its car (trackCallName, oXigen); o.car: the index of the car whose controller
   * called (-1: none, or a call that is not a controller's); o.director: the press is the Race Director's; o.flag: the race's flag; o.callAt:
   * the time of the last first press of the same controller (race.ts keeps one per car; 0: none); o.t: now; o.win: the second-press window
   * (ms); o.racing: the race runs or is paused. → act: 'power' (switch the track power), 'yellow' (the yellow flag on or off), 'red', 'call' (a
   * call for car o.car: the yellow flag and the call card), 'none'; callAt: the first press to keep for that controller */
  function callRoute(o: SF.CallRouteInput): { act: 'power' | 'yellow' | 'red' | 'call' | 'none'; callAt: number } {
    if (o.mode === 'power') return { act: 'power', callAt: o.callAt };
    if (!o.racing || o.mode === 'none') return { act: 'none', callAt: o.callAt };
    // (review) under red a controller's press does nothing: only the Race Director lifts red (a press of his restarts the race)
    if (o.flag === 'red') return o.director ? { act: 'red', callAt: 0 } : { act: 'none', callAt: 0 };
    const named = !o.director && !!o.named && Number.isInteger(o.car) && o.car >= 0;
    if (o.mode === 'yellow') return { act: named ? 'call' : 'yellow', callAt: o.callAt };
    if (o.mode === 'red') return { act: 'red', callAt: o.callAt };
    // Yellow, then Red: a second press of the same controller (or of the Race Director) within the window is the red flag
    if (o.callAt && o.t - o.callAt <= o.win) return { act: 'red', callAt: 0 };
    return { act: named ? 'call' : 'yellow', callAt: o.t };
  }

  // ---- Carrera: the flags, in the words every screen uses ----
  const CU = {
    callNote: 'The controllers have no call button the PC can see.',
    callHow: 'A driver’s call is made by the Race Director: Ctrl + the car number, or Call on the Race Director page.',
    yellow: 'The pace car comes out (SlotForge presses PACE CAR). The cars follow it; Yellow again brings it in.',
    yellowSlow: 'Every car runs one speed level slower (this track has no pace car). Yellow again gives the speed back.',
    red: 'The pace car comes out and the screen says "stop the cars". The Control Unit keeps the power on.',
    redWarn: 'Red does not switch a Carrera track off.',
    redWarnSub: 'Red and Pause send the pace car out; the cars keep their power. Stop them at the track. The race screen says so.',
    // (C1, C11) red with the cars held
    redHold: 'Red and Pause hold every car still (host throttle, firmware 3.38/3.39).',
    redStart: "Red and Pause press START: the Control Unit's lights go all red and every car is held.",
    redHeldSub: 'The cars get their power back when the race resumes. Crossings while held are not counted.',
    stopCars: 'stop the cars at the track: the pace car is out; the Control Unit keeps the power on.',
    stopCarsNoPace: 'stop the cars at the track: the Control Unit keeps the power on.',
    // (C14) with SlotForge connected START keeps the Control Unit's clock and the tanks [FW §3.1]
    startKeyHint:
      "START puts the Control Unit's lights at all red and holds every car (no power). Resume runs its start lights again: the tanks are kept, its own clock and lap count start again, and the race keeps Grid's.",
    // Race Control (RaceControl.stateOf): a red flag, a pause and a yellow on a Carrera track; the race paused by START on the Control Unit
    rcRed: 'The pace car is out; the Control Unit keeps the power on. Stop the cars at the track. Resume brings the pace car in.',
    rcPaused: 'The race clock stops; the cars do not: the pace car is out. Stop them at the track. Resume brings the pace car in.',
    rcYellow: 'The pace car is out: the cars follow it. Yellow again (or Y) brings it in and goes green.',
    // (a track without a pace car)
    rcRedNoPace: 'The Control Unit keeps the power on. Stop the cars at the track, then Resume.',
    rcPausedNoPace: 'The race clock stops; the cars do not. Stop them at the track, then Resume.',
    rcYellowSlow: 'Every car runs one speed level slower. Yellow again (or Y) goes green.',
    // (the start waits at all red)
    rcWait:
      'All red: put the cars on the grid. Drivers can lower their starting fuel with the lane-change button. Go (or START on the Control Unit) runs the lights.',
    rcStartKey: 'The Control Unit is at all red: the cars have no power. Resume runs its start lights (START twice).',
    // the Race Director page, after Red
    notice: '<b>Red flag: stop the cars at the track.</b> The pace car is out; a Carrera track keeps its power.',
    // (the cars are held under red and a pause: the START hold or host throttle)
    noticeHeld: '<b>Red flag: every car is held.</b> The cars get their power back when the race resumes.'
  };

  // the Race Director page's strip on a Carrera track: what each button does, under its name (the long words go on a phone)
  // (held: red and a pause hold the cars, devicefacts.ts redStops)
  // (pace: the track has a pace car)
  const directorSub = (cmd: string, held = false, pace = true): string =>
    (
      ({
        pause: held ? 'cars held' : pace ? 'pace car<span class="dir-lg"> out</span>' : 'stop the cars',
        yellow: pace ? 'pace car<span class="dir-lg"> out</span>' : 'cars slower',
        red: held ? 'cars held' : `${pace ? '<span class="dir-lg">pace car · </span>' : ''}stop the cars`
      }) as Record<string, string>
    )[cmd] || '';

  /** what the cars do while a call's yellow flag is out, for the line of the call card: device, the setup's trackCallYellowPower, the setup (its
   * pace speed on oXigen) */
  function yellowEffect(device: string, yellowPower: string | null | undefined, setup?: Record<string, unknown> | null) {
    const f = DF().of(device, setup);
    if (f.paceCar === 'key') return 'the pace car is out';
    if (f.topSpeed === 'program') return 'every car runs slower';
    if (f.topSpeed !== 'live') return '';
    return yellowPower === 'off' ? 'the cars are stopped' : `the cars run at the pace speed (${f.yellowPace}\u00a0%)`;
  }

  // the start lights of the Control Unit: three of five on (a picture)
  const GANTRY = '<span class="gantry" aria-hidden="true"><i class="r"></i><i class="r"></i><i class="r"></i><i></i><i></i></span>';
  const GANTRY_SM = '<span class="gantry sm" aria-hidden="true"><i class="r"></i><i class="r"></i><i class="r"></i></span>';

  // ---- the race setup form: the notes of a device (fields of type 'devicenote', drawn by database.ts) ----
  /** k: which note; o.get: the form's values; o.settings: App Settings (whose fuel runs a Carrera race); o.firmware: the Control Unit's firmware when
   * known (connected); keys: it can press START from the PC (3.31 or later) */
  function note(
    k: string,
    o: { get: (key: string) => unknown; settings?: SF.Settings | null; firmware?: { version: string; keys: boolean } | null }
  ) {
    const sp = speedNote(k);
    if (sp) return sp;
    if (k === 'oxred')
      return `<div class="dv-ask"><span class="fu-q">Under red the cars</span><span class="hint">Always stop (the dongle's PAUSE); laps driven then are held. Nothing to set.</span></div>`;
    const pace = ((o.settings || {}).cuOptions || {}).paceCar !== false && ((o.settings || {}).cuOptions || {}).pitLane !== false;
    // (under red the Control Unit: a firmware that takes no key from the PC cannot be held at START, and sends the pace car out)
    const how =
      o.get('cuRed') === 'start' && o.firmware && !o.firmware.keys ? 'pace' : !pace && o.get('cuRed') === 'pace' ? 'start' : o.get('cuRed');
    if (k === 'cuflags')
      return `<div class="dvnote"><span class="dvt">CU</span><b>${esc(CU.callNote)}</b><p>${esc(CU.callHow)}</p><ul class="facts"><li><span>Yellow flag</span><span>${esc(pace ? CU.yellow : CU.yellowSlow)}</span></li><li><span>Red flag, Pause</span><span>${esc(how === 'start' ? CU.redStart : how === 'hold' ? CU.redHold : CU.red)}</span></li></ul></div>`;
    if (k === 'culights') {
      // (docs/previews/carrera-start-lights.html A) the Control Unit's lights: START from the PC needs firmware 3.31 or later
      const fw = o.firmware || null,
        start =
          fw && !fw.keys
            ? `Press START on the Control Unit twice: this firmware (${esc(fw.version)}) cannot be started from the PC.`
            : 'Start race presses START on the Control Unit twice: all red, then the count.' +
              (fw ? '' : ' (Firmware 3.31 or later; with older firmware, press START on the Control Unit.)');
      const num = (v: unknown, d: number) =>
          v === '' || v === undefined || v === null || !Number.isFinite(Number(v)) ? d : Math.max(0, Number(v)),
        lo = num(o.get('lightsMin'), 1),
        hi = num(o.get('lightsMax'), 5),
        span = lo === hi ? `${lo}` : `${Math.min(lo, hi)}–${Math.max(lo, hi)}`;
      return `<div class="cu-lights">${GANTRY}<b>The Control Unit runs its own lights.</b><ul class="facts"><li><span>Start</span><span>${start}</span></li><li><span>The lights</span><span>Five lights about a second apart, then out. The Control Unit sets the timing; SlotForge starts the race at its GO.</span></li><li><span>A jump start</span><span>The Control Unit says it, not which car. Start again (START twice).</span></li></ul></div><p class="dv-keep">The times set for SlotForge's own lights (${esc(span)} s) are kept for a race on another device.</p>`;
    }
    if (k === 'cufuel') {
      // (FF2) one fuel in a race: the Control Unit's own by default, or Grid's Fuel System
      if (!o.get('fuelRules')) return '';
      return (((o.settings || {}).cuOptions || {}) as { fuelSource?: string }).fuelSource === 'slotforge'
        ? `<div class="dvnote"><span class="dvt">CU</span><b>This Fuel System runs the race.</b><p>Switch fuel mode off at the Control Unit: with it on, the Control Unit slows an empty car and drops its laps.</p></div>`
        : `<div class="dvnote warn"><span class="dvt">CU</span><b>Not used: the Control Unit's own fuel runs the race.</b><p>Tank, refuelling and box call come from the Control Unit. To use this Fuel System, choose SlotForge fuel in <button type="button" class="linkish" data-hw-open="carrera">Timing Hardware › Carrera</button>.</p></div>`;
    }
    if (k === 'cured') {
      // (C1, C11) with the cars held (host throttle, or START held at all red) red does stop a Carrera track
      if (how === 'hold' || how === 'start')
        return `<div class="dvnote"><span class="dvt">CU</span><b>${esc(how === 'hold' ? CU.redHold : CU.redStart)}</b><p>${esc(CU.redHeldSub)}</p></div>`;
      return `<div class="dvnote warn"><span class="dvt">CU</span><b>${esc(CU.redWarn)}</b><p>${esc(CU.redWarnSub)}</p></div>`;
    }
    return '';
  }

  // (SlotForge Grid, oXigen speed effects) what waits for a hardware test, as the race setup form says it (the test ids of docs/RACE-NIGHT-HARDWARE-TESTS.md)
  const HW_WAIT: Record<string, [string, string]> = {
    oxbrake: ['T15', "Softer brakes: the car rolls further before it stops (command 5, the lower of every car's and its own value). "]
  };
  /** (docs/previews/race-review-controls.html 13) the Layout Editor's note on a widget about sector times, while the timing hardware has none; card: a
   * card, which says why in a line of its own; '' else */
  function sectorNote(device: string | null | undefined, card = false) {
    const f = DF().of(device);
    if (!f.laps || f.sectors) return '';
    const name = f.system || 'this timing hardware';
    return `<div class="dvnote ed-secnote"><span class="dvt">${esc(f.tile || '–')}</span><b>No sector times on ${esc(name)}</b><p>Sector times come from Carrera Check Lanes. With ${esc(name)} as the timing hardware ${card ? 'this widget has no sectors to show; in a race it says why.' : 'this widget has nothing to show; in a race it says "No sectors".'}</p></div>`;
  }
  /** (the user: no "waits for a hardware test" marks in the app; the tests are in docs/RACE-NIGHT-HARDWARE-TESTS.md only) */
  const hwTag = (_test: string) => '';
  function speedNote(k: string) {
    const w = HW_WAIT[k];
    return w ? `<div class="dvnote hw"><span class="dvt">OX</span><b>Brakes</b><p>${esc(w[1])}</p></div>` : '';
  }
  const paceIdOf = (s: Record<string, unknown>) => Math.max(1, Math.min(6, Math.round(Number(s.arcPaceId) || 6)));
  /** (Scalextric Pro) the setup gives its pace car the car ID of its ghost car */
  const paceClash = (s: Record<string, unknown>) =>
    s.arcPace === 'on' &&
    ['practice', 'qualifying', 'race', 'solo'].includes(String(s.sessionType || 'race')) &&
    ['beat', 'pacer', 'smart'].includes(String(s.ghost)) &&
    s.ghostCar !== 'virtual' &&
    Math.round(Number(s.ghostArcId) || 6) === paceIdOf(s);
  const list = (a: string[]) => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
  /** what the timing hardware does not do for this race setup, and what Grid does instead, one line each for the race check: f: the device
   * (Devices.factsOf); s: the race setup; x: its Penalty and Safety Car systems, and the car IDs its cars have (ids); a session without race systems (Time Tokens, Solo): nothing */
  function raceNotes(
    facts: Partial<SF.DeviceRaceFacts>,
    s: Record<string, unknown> | null | undefined,
    x: { penalty?: Record<string, unknown> | null; safetyCar?: Record<string, unknown> | null; ids?: number[] } = {}
  ): string[] {
    if (!s || s.sessionType === 'tokens' || s.sessionType === 'solo') return [];
    const f: SF.DeviceRaceFacts = { ...DF().DEFAULTS, ...facts };
    const out: string[] = [],
      fuel = !!s.fuelRules && f.fuel === 'grid',
      swaps = s.sessionType === 'endurance';
    if (f.fuel === 'device' && s.fuelRules)
      out.push(
        "The Control Unit's own fuel runs this race, so the Fuel System of the setup does not. Choose the fuel in Timing Hardware › Carrera."
      );
    const work = [
      ...(fuel ? ['refuelling'] : []),
      ...(s.tyreWear ? ['tyre changes'] : []),
      ...(s.damageSystem ? ['repairs'] : []),
      ...(s.serviceStop === 'on' ? ['the Service Stop'] : []),
      ...(swaps ? ['driver swaps in the pits'] : [])
    ];
    if (f.pit === 'none') {
      if (work.length) out.push(`This track has no pit lane, so these cannot happen: ${list(work)}.`);
      const stays = [
        ...(fuel ? ['a tank is never filled again'] : []),
        ...(s.tyreWear ? ['worn tyres stay on, and mandatory stops are not asked for'] : []),
        ...(s.damageSystem ? ['damage stays until the end'] : []),
        ...(swaps ? ['the Race Director confirms each driver swap with the button'] : [])
      ];
      if (stays.length) out.push(`Without a pit lane ${list(stays)}. Nobody gets penalty points for a stop that cannot be made.`);
      if (s.penaltySystem)
        out.push(
          'Without a pit lane a stop-and-go adds its seconds to the race time, and so does a drive-through (the seconds of its stop-and-go).'
        );
    } else if (f.pit === 'stop') {
      const secs = (n: number) => `${n} second${n === 1 ? '' : 's'}`;
      if (s.penaltySystem)
        out.push(
          'A drive-through is served as a short pit stop: the driver stops, holds the brake for ' + secs(f.pitBrakeS) + ' and drives on.'
        );
      const hold = s.pitHold === '' || s.pitHold === undefined || s.pitHold === null ? 2 : Number(s.pitHold);
      if (work.length && hold < f.pitBrakeS)
        out.push(
          `A pit stop starts when the brake is held for ${secs(f.pitBrakeS)} (${list(work)}), also with a pit hold time of ${hold} s.`
        );
    }
    // ---- the setup's settings that do nothing here (made for other hardware: the setup keeps them) ----
    const can = (u: SF.DeviceUse) => DF().use(f, u),
      p = x.penalty,
      slows =
        !!s.penaltySystem &&
        !!p &&
        ((Number(p.repeatCount ?? 3) > 0 && (p.repeatAct || 'slow') === 'slow') ||
          (Array.isArray(p.types) && p.types.some((t: { effect?: unknown } | null) => !!t && t.effect === 'slow')));
    if (slows && !can('slowCar'))
      out.push('On this timing hardware no car is slowed on track as a penalty: a slow-down becomes a drive-through.');
    if (s.ghost === 'smart' && s.ghostCar !== 'virtual' && !f.ghostSpeed)
      out.push(
        'The ghost car laps at the speed set on the Control Unit, so it cannot follow the drivers: the Smart ghost is raced as Beat the Ghost, against the laps it really drives.'
      );
    // (Scalextric Pro) the pace car needs a car ID of its own; the ghost's or a driver's keeps it
    if (s.arcPace === 'on' && s.safetyCar && f.paceCar === 'drive' && can('paceCarOut')) {
      const id = paceIdOf(s),
        clash = paceClash(s) ? 'is the ghost car' : (x.ids || []).includes(id) ? 'has a driver in this race' : '';
      if (clash)
        out.push(
          `Car ID ${id} of the pace car ${clash}, so there is no pace car: the Safety Car holds the field at its pace. Choose another car ID in the race setup (Car control › Pace car).`
        );
    }
    if (!f.laps) return out; // (no timing hardware: the keys, nothing acts on the cars)
    const programs = f.topSpeed === 'program' && s.cuSlow === 'on',
      // (Car control is on in a new setup made on hardware that slows a car: named only when the race has something that would slow one)
      slowed = fuel || !!(s.tyreWear || s.damageSystem || s.weather || s.multiClass) || [s.bop, s.rookie, s.ccLevels].includes('on'),
      dead = [
        ...(s.carControl === 'on' && slowed && f.topSpeed !== 'live' && !programs ? ['the race systems slowing the cars'] : []),
        ...(s.oxLaneButtons === 'off' && !f.lockLanes ? ['the lane-change buttons off'] : []),
        ...(s.oxLanes === 'locked' && !f.lockLanes ? ['lane changes locked under yellow'] : []),
        ...(s.safetyCar && x.safetyCar && x.safetyCar.lanes === 'locked' && !f.lockLanes
          ? ['lane changes locked behind the Safety Car']
          : []),
        ...(s.trackCallYellowPower === 'off' && !can('call') ? ['stopping the cars under yellow'] : []),
        ...(s.oxStart === 'yellow' && !can('paceStart') ? ['the start under yellow'] : []),
        ...((s.oxP2p === 'gap' || s.oxP2p === 'button') && !can('pushToPass') ? ['push-to-pass'] : []),
        ...(s.cuPitLimit === 'on' && f.pitSpeed === 'none' ? ['the pit-lane limiter'] : [])
      ];
    if (dead.length)
      out.push(
        `Not on this timing hardware, so without effect in this race: ${list(dead)}. The setup keeps the setting${dead.length > 1 ? 's' : ''}.`
      );
    if (s.bop === 'on' && !fuel && !(can('speedFx') && s.carControl === 'on' && s.ccBop !== 'off'))
      out.push(
        `Balance of Power does nothing in this race: here it works through a Fuel System${can('speedFx') ? ' or Car control' : f.fuel === 'device' ? ' of Grid' : ''}${f.topSpeed === 'program' ? ' (between heats, Program the field sets each car a speed level)' : ''}.`
      );
    if (s.cuRed === 'start' && f.paceCar === 'key' && !f.startFromPc)
      out.push(
        'This Control Unit cannot be held at START from the PC (firmware 3.31 or later): under red and in a pause the pace car comes out and the cars keep their power. Stop them at the track.'
      );
    if (s.serviceStop === 'on' && !f.stopCar && f.topSpeed === 'program' && f.pit === 'lane')
      out.push(
        'The Service Stop cannot keep a car still by itself: switch on Hold cars that must stand (Car control), or let the drivers wait.'
      );
    if (s.pushSave && f.fuel === 'device')
      out.push("Push & Save changes the tyre wear only: the Control Unit's own fuel does not follow it.");
    return out;
  }
  /** what the track's settings for this device do to the race, one line each for the race check (its button opens the track): { title, sub } */
  function trackNotes(
    facts: Partial<SF.DeviceRaceFacts>,
    s: Record<string, unknown> | null | undefined,
    track: { name?: unknown; oxPitLaps?: unknown } | null | undefined
  ): { title: string; sub: string }[] {
    if (!s || !track || s.sessionType === 'tokens' || s.sessionType === 'solo') return [];
    const f: SF.DeviceRaceFacts = { ...DF().DEFAULTS, ...facts };
    if (!f.pitLapRule || track.oxPitLaps !== 'none') return [];
    const work = [
      ...(s.fuelRules && f.fuel === 'grid' ? ['fuel stops'] : []),
      ...(s.tyreWear ? ['tyre changes'] : []),
      ...(s.damageSystem ? ['repairs'] : []),
      ...(s.serviceStop === 'on' ? ['a Service Stop'] : [])
    ];
    if (!work.length) return [];
    return [
      {
        title: 'Every pit stop costs a lap in this race',
        sub: `Laps in the pit lane is "Do not count" on ${String(track.name || '').trim() || 'this track'} (Lap timing), and this race has ${list(work)}. Fine if your pit lane runs past the line; otherwise count at the entry.`
      }
    ];
  }
  /** the notes of the timing hardware over the final check: cars that are still held (DeviceBinding.heldNow), a finish too close to call */
  function finalNotes(
    eng: Pick<SF.Race, 'closeFinish' | 'cars' | 'crossClock' | 'cfg'> | null | undefined,
    held?: { title: string; text: string } | null
  ) {
    const tile = `<span class="dvt">${esc(DF().of(eng?.cfg.device).tile || '–')}</span>`,
      [title, ...rest] = closeFinish(eng).split(/(?<=\.) (?=The )/);
    return [
      held ? `<div class="dvnote warn">${tile}<b>${esc(held.title)}</b><p>${esc(held.text)}</p></div>` : '',
      title ? `<div class="dvnote">${tile}<b>${esc(title)}</b><p>${esc(rest.join(' '))}</p></div>` : ''
    ].join('');
  }
  /** the neighbours of a result that crossed closer together than the device can tell apart (engine.ts closeFinish), '' when there are none */
  function closeFinish(eng: Pick<SF.Race, 'closeFinish' | 'cars' | 'crossClock' | 'cfg'> | null | undefined) {
    const close = eng && typeof eng.closeFinish === 'function' ? eng.closeFinish() : [];
    if (!close.length) return '';
    const name = (i: number) => String(eng!.cars[i].driverName || 'Car ' + (eng!.cars[i].lane + 1)),
      unit = DF().of(eng!.cfg.device).unit;
    return `Too close to call: ${close.map(x => `${name(x.a)} and ${name(x.b)} (${(x.ms / 1000).toFixed(2)} s)`).join(', ')}. ${unit.charAt(0).toUpperCase() + unit.slice(1)} times a crossing to about ${eng!.crossClock.close / 1000} s; correct the time here if you saw it the other way round.`;
  }
  // (C20, docs/previews/carrera-apps-comparison.html "False starter" option A) the jump-start card of Race Control: the Control Unit's lamps
  // (the false starter's blinks in phase 9: L1 car 1, L2 car 2, L4 car 3, L5 car 4, L3 car 5 or 6) and a button per car of the race
  const cuLamps = (blink: number[] = []) =>
    `<span class="cuface" aria-hidden="true">${[1, 2, 3, 4, 5].map(n => `<i class="${blink.includes(n) ? 'blink' : ''}">L${n}</i>`).join('')}</span>`;
  function jumpCardHtml(cars: { address: number; lamp: number; name: string }[], rule: string, secs: number) {
    const what =
      rule === 'time'
        ? `${secs} s added`
        : rule === 'points'
          ? 'a penalty point'
          : rule === 'drive'
            ? 'a drive-through, given when the race starts'
            : 'named in the log, no penalty';
    return `<div class="rc-call cu-jump" role="group" aria-label="Jump start"><div class="rc-cl-lane">⚑</div><div><h3>Jump start</h3><p>The Control Unit stopped the start. The blinking lamp shows the car that moved: tap it. This race: ${esc(what)}. Start runs the lights again.</p></div>
<div class="rc-cl-acts">${cuLamps()}<span class="chipline">${cars
      .map(
        c => `<button type="button" class="btn sm" data-cu-jump="${c.address}" title="${esc(c.name)}">L${c.lamp} · ${esc(c.name)}</button>`
      )
      .join('')}</span><button type="button" class="btn sm" data-cu-jump="0">Nobody · no penalty</button></div></div>`;
  }
  const api = {
    hwTag,
    HW_WAIT,
    sectorNote,
    chosen,
    callRoute,
    CU,
    directorSub,
    yellowEffect,
    note,
    raceNotes,
    paceClash,
    trackNotes,
    closeFinish,
    finalNotes,
    GANTRY_SM,
    esc,
    jumpCardHtml,
    cuLamps
  };
  root.DeviceWords = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var DeviceWords: typeof DeviceWordsLib;
