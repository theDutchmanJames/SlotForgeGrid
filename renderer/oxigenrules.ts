// SlotForge Grid: the race rules the oXigen controllers enforce (docs/previews race-rules-devices.html, chrono-rms-comparison.html; option A
// of each, push-to-pass B first with A as a choice). The race setup holds them (schema.ts, Start and flags, Pits and service, Race systems);
// OxigenLink.bindRace sends them (oxigenlink.ts, its "race rules" functions); every screen reads them from the race log and the cars (car.dev,
// car.ruleSlow), as the ghost widgets do, so Live Race shows what the race computer shows.
//   O3  lane changes locked under yellow (race state 15)             R7  lane-change buttons off while racing (state 15, byte 1 = full)
//   O4  an automatic yellow for a car off the track for N ms (2000)  R4  live track power and the live switches on Race Control
//   O5  the pit-lane speed limit (command 1, global and per car)     R6  send a car to the pit lane (min speed + forced lane, back at pit-in)
//   O7  a slow-down penalty (slow to N % for M laps)                 R9  a call with both lane-change buttons
//   O14 push-to-pass (B: within N s at the line; A: the round button) R10 a yellow call ended from the controller
//   O15 lane-change button counts (data for the statistics)         R11 the device state (INFO) in Live Race, short-lap and reset-lap marks
//   O16 bring the cars in after the flag (global min speed + lane)    R12 start under yellow
// The race-night hardware tests of these rules are docs/RACE-NIGHT-HARDWARE-TESTS.md O12-O24 (the app offers every rule plainly).
// Pure: options, decisions and HTML; tested in Node (tests/oxigenrules.test.ts).
const OxigenRulesLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  'use strict';
  const esc = (s: unknown) =>
    String(s ?? '').replace(/[&<>"]/g, c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }) as Record<string, string>)[c]);
  type Ev = SF.RaceEvent & Record<string, unknown>;
  // any: the race engine (its events, cars and cfg are read as they are), on the race window or a second screen
  type Eng = any;

  const DF = (): typeof DeviceFactsLib => root.DeviceFacts || require!('./devicefacts.js');

  // ---- the setup ----
  const num = (v: unknown, d: number, lo: number, hi: number) =>
    v === '' || v === null || v === undefined || !Number.isFinite(Number(v)) ? d : Math.max(lo, Math.min(hi, Number(v)));
  const pick = <T extends string>(v: unknown, list: readonly T[], d: T): T => (list.includes(v as T) ? (v as T) : d);
  /** the race rules of a race setup, with the defaults for anything missing */
  function options(setup: Record<string, unknown> | null | undefined) {
    const s = setup || {},
      kers = s.oxP2p === 'button' && s.oxP2pGets === 'kers';
    return {
      start: pick(s.oxStart, ['green', 'yellow'] as const, 'green'),
      yellowPct: DF().yellowPct(s),
      lanes: pick(s.oxLanes, ['free', 'locked'] as const, 'free'),
      laneButtons: pick(s.oxLaneButtons, ['on', 'off'] as const, 'on'),
      autoMs: Math.round(num(s.oxAutoCall, 2000, 0, 60000)),
      autoAct: pick(s.oxAutoAct, ['yellow', 'red'] as const, 'yellow'),
      callWith: pick(s.oxCallWith, ['round', 'lanes', 'either'] as const, 'round'),
      callFrom: pick(s.oxCallFrom, ['any', 'off'] as const, 'any'),
      callEnds: pick(s.oxCallEnds, ['director', 'caller', 'any'] as const, 'director'),
      redEnds: pick(s.oxRedEnds, ['director', 'caller', 'any'] as const, 'director'),
      pitLimit: s.oxPitLimit !== 'off',
      pitPct: num(s.oxPitSpeed, 35, 5, 100),
      pitSide: pick(s.oxPitSide, ['down', 'up'] as const, 'down'),
      sendPct: num(s.oxSendSpeed, 20, 5, 100),
      sendStop: s.oxSendThen !== 'drive',
      sendRollMs: Math.round(num(s.oxSendRoll, 0.5, 0, 10) * 1000),
      bringPct: num(s.oxBringSpeed, 12, 5, 100),
      push: pick(s.oxP2p, ['off', 'gap', 'button'] as const, 'off'),
      kers, // (the push by the button is KERS: it charges again, kersOf)
      kersMs: Math.round(num(s.oxKersCharge, 12, 1, 300) * 1000),
      kersLift: s.oxKersHow === 'lift',
      kersFull: s.oxKersStart === 'full',
      pushField: kers ? num(s.oxKersField, 80, 50, 99) : num(s.oxP2pField, 95, 50, 100),
      pushGapMs: Math.round(num(s.oxP2pGap, 1, 0.1, 10) * 1000),
      pushMs: Math.round((kers ? num(s.oxKersPush, 3, 1, 60) : num(s.oxP2pPush, 5, 1, 60)) * 1000),
      pushCount: Math.round(num(s.oxP2pCount, 6, 1, 99)),
      pushNotLast: Math.round(num(s.oxP2pNotLast, 2, 0, 99))
    };
  }
  type Opts = ReturnType<typeof options>;
  /** a percentage as the dongle's 0-255 */
  const value = (pct: number, top = 255) => Math.max(0, Math.min(255, Math.round((top * Math.max(0, Math.min(100, pct))) / 100)));
  /** a percentage as command 3's minimum speed (0-127) */
  const minSpeed = (pct: number) => Math.max(0, Math.min(127, Math.round((127 * Math.max(0, Math.min(100, pct))) / 100)));

  // ---- the race state the rules send (oxigenlink.ts raceState) ----
  /** base: the state of the race (OxigenLink.stateFor); o: the rules; live: what Race Control changed; returns the state and byte 1 */
  function raceState(
    base: SF.OxigenRaceState,
    o: Opts,
    st: { max: number; pace: number; startYellow: boolean; bringIn: boolean; laneButtons: boolean; firstFrame: boolean }
  ): { race: SF.OxigenRaceState; maxSpeed: number; why: string } {
    if (st.bringIn) return { race: 'run', maxSpeed: st.pace, why: 'bring-in' }; // (O16: after the flag the cars drive themselves in)
    // (R12) a start under yellow: the start frame is a plain Run at the pace speed (Start after Stop zeroes the dongle: only stop -> run is
    // documented to do it), then flagged until the leader's first crossing
    if (base === 'run' && st.startYellow)
      return st.firstFrame
        ? { race: 'run', maxSpeed: st.pace, why: 'start-yellow' }
        : { race: o.lanes === 'locked' ? 'flag-nolane' : 'flag', maxSpeed: st.pace, why: 'start-yellow' };
    if (base === 'flag') return { race: o.lanes === 'locked' ? 'flag-nolane' : 'flag', maxSpeed: st.pace, why: 'yellow' }; // (O3)
    // (R7) the buttons off: state 15 at full speed. The start frame is a plain Run first, as R12's: only stop -> run zeroes the dongle
    if (base === 'run' && !st.laneButtons)
      return st.firstFrame
        ? { race: 'run', maxSpeed: st.max, why: 'buttons-start' }
        : { race: 'flag-nolane', maxSpeed: st.max, why: 'buttons' };
    return { race: base, maxSpeed: st.max, why: '' };
  }

  // ---- push-to-pass (O14) ----
  /** B: does car i get a push at its crossing at time t? Another car of the race crossed the line within gapMs before it, on the same lap or
   * ahead (more laps), and the race is not in its last laps. cars: { laps, last } of each car (engine cars), lapLimit 0: none */
  function pushAtLine(
    cars: ({ laps?: number[]; last?: number; done?: boolean; retired?: boolean } | null)[],
    i: number,
    t: number,
    o: Opts,
    lapLimit: number
  ) {
    const me = cars[i];
    if (!me || o.push !== 'gap') return false;
    const mine = (me.laps || []).length;
    if (lapLimit > 0 && o.pushNotLast > 0 && mine > lapLimit - o.pushNotLast) return false;
    return cars.some((c, j) => {
      if (!c || j === i || c.done || c.retired) return false;
      const dt = t - Number(c.last);
      return Number.isFinite(dt) && dt >= 0 && dt <= o.pushGapMs && (c.laps || []).length >= mine;
    });
  }
  /** every car that gets a push at car i's crossing at t: car i (pushAtLine), and a car on the same lap that crossed less than `close` ms before it.
   * The dongle cannot tell which of two such cars was ahead (devicefacts.ts precisionMs), so the one behind is never left without its push: both get one */
  function pushersAtLine(cars: Parameters<typeof pushAtLine>[0], i: number, t: number, o: Opts, lapLimit: number, close: number) {
    if (!pushAtLine(cars, i, t, o, lapLimit)) return [];
    const mine = (cars[i]!.laps || []).length;
    return [
      i,
      ...cars.flatMap((c, j) =>
        c && j !== i && !c.done && !c.retired && (c.laps || []).length === mine && t - Number(c.last) >= 0 && t - Number(c.last) < close
          ? [j]
          : []
      )
    ];
  }
  /** KERS of every car (by its lane, 0 empty to 1 full): it charges while the binding says so and is used only when it is full */
  function kersOf(o: Pick<Opts, 'kersMs' | 'kersFull'>) {
    const charge = new Map<number, number>();
    let last: number | null = null;
    const at = (lane: number) => charge.get(lane) ?? (o.kersFull ? 1 : 0);
    return {
      full: (lane: number) => at(lane) >= 1,
      /** in steps of 5, and 100 only when it can be used (every second screen gets it) */
      pct: (lane: number) => (at(lane) >= 1 ? 100 : Math.min(95, Math.floor(at(lane) * 20 + 1e-6) * 5)),
      use(lane: number) {
        if (at(lane) < 1) return false;
        charge.set(lane, 0);
        return true;
      },
      /** the time since the last step goes to the lanes that charge; returns the lanes that became full. A long silence charges 3 s at most */
      step(t: number, lanes: number[]) {
        const dt = last === null ? 0 : Math.max(0, Math.min(3000, t - last));
        last = t;
        return lanes.filter(lane => {
          const was = at(lane);
          if (was >= 1) return false;
          const now = Math.min(1, was + dt / o.kersMs);
          charge.set(lane, now > 1 - 1e-9 ? 1 : now);
          return now > 1 - 1e-9;
        });
      },
      clear() {
        charge.clear();
        last = null;
      }
    };
  }
  /** the speed source of a car for car control (carcontrol.ts 'ruleSlow'): a slow-down penalty (O7) and the push-to-pass field cap (O14) */
  function slowOf(
    car: { slowPen?: SF.CarSlowPenalty | null; laps?: number[]; done?: boolean } | null | undefined,
    o: Opts,
    st: { pushing: boolean; racing: boolean; green: boolean }
  ): SF.CarRuleSlow | null {
    if (!car || car.done || !st.racing) return null;
    const p = car.slowPen,
      left = p ? p.until - (car.laps || []).length : 0;
    const pen = p && left > 0 ? { src: 'penalty', pct: Math.max(0, Math.min(100, p.pct)), left } : null;
    const cap = o.push !== 'off' && st.green && !st.pushing && o.pushField < 100 ? { src: 'push', pct: o.pushField } : null;
    if (pen && (!cap || pen.pct <= cap.pct)) return pen;
    return cap;
  }

  // ---- what the device says about a car (R11, ChronO2's INFO words) ----
  /** the INFO word of a car from car.dev (and its pit mark): '' when the device says nothing */
  function info(d: SF.CarDevice | null | undefined, pit?: boolean): { key: string; text: string } {
    if (!d || d.kind !== 'oxigen') return { key: '', text: '' };
    if (d.link === 'off') return { key: 'ctl', text: `Controller off${Number.isFinite(d.ago) ? ' ' + d.ago + ' s' : ''}` };
    if (d.reset) return { key: 'rst', text: 'Car lost power' };
    if (d.send) return { key: 'send', text: 'Driving to the pit lane' };
    if (d.sentIn === 'stop') return { key: 'send', text: 'Stopped in the pit lane' };
    if (d.pit || pit) return { key: 'pit', text: 'In the pit lane' };
    if (d.track === 'off') return { key: 'off', text: `Off the track${Number.isFinite(d.off) ? ' ' + d.off + ' s' : ''}` };
    if (d.track === 'on') return { key: 'on', text: 'On track' };
    return { key: '', text: '' };
  }

  // ---- the race log: what every screen reads ----
  const evs = (eng: Eng) => (eng && Array.isArray(eng.events) ? (eng.events as Ev[]) : []);
  const lastOf = (list: Ev[], type: string, car?: number) => {
    for (let k = list.length - 1; k >= 0; k--)
      if (list[k] && list[k].type === type && (car === undefined || list[k].car === car)) return list[k];
    return null;
  };
  /** the race-wide state of the rules, from the log: lanes locked, the automatic call, the track power, the pit limit, start yellow, bring-in */
  function stateOf(eng: Eng) {
    const l = evs(eng),
      lock = lastOf(l, 'oxigen-lanelock'),
      auto = lastOf(l, 'oxigen-autocall'),
      pw = lastOf(l, 'oxigen-power'),
      pit = lastOf(l, 'oxigen-pitlimit'),
      sy = lastOf(l, 'oxigen-startyellow'),
      br = lastOf(l, 'oxigen-bringin'),
      pp = lastOf(l, 'oxigen-p2p');
    return {
      on: !!(lock || auto || pw || pit || sy || br || pp),
      lanes: lock && lock.locked ? 'locked' : 'free',
      lanesWhy: lock && lock.locked ? String(lock.why || '') : '',
      auto: auto ? { on: !!auto.on, ms: Number(auto.ms) || 0 } : null,
      power: pw ? Number(pw.pct) || 100 : 100,
      powerLap: pw ? Number(pw.lap) || 0 : 0,
      pit: pit && Number(pit.pct) > 0 ? Number(pit.pct) : null,
      startYellow: !!(sy && sy.on),
      bringIn: !!(br && br.on),
      push: pp ? { mode: String(pp.mode || ''), field: Number(pp.field) || 100, secs: Number(pp.secs) || 0 } : null
    };
  }

  // ---- Race Control: the oXigen row (R4 live power, O4 and R7 live switches, O16, R6, O5 per car, O3/R12 pills) ----
  /** st: the binding's rules() and the cars of the race ({ i, name, car }) */
  function rcHtml(st: SF.OxigenRulesStatus | null | undefined, cars: { i: number; name: string; num: number }[]) {
    if (!st) return '';
    const num = (i: number) => cars.find(c => c.i === i)?.num ?? i + 1; // (the number on the car: not its place in the list of cars)
    const pill = (text: string, tone: string, title = '') =>
      `<span class="oxr-pill ${tone}"${title ? ` title="${esc(title)}"` : ''}>${esc(text)}</span>`;
    const pills = [
      st.paced ? pill(`Pace ${st.pacePct} %`, 'pace') : '',
      st.lanesLocked ? pill('Lanes locked', 'lock', 'Race state 15: the lane-change buttons do nothing') : pill('Lanes free', 'plain'),
      st.auto.on ? pill(`Auto call ${(st.auto.ms / 1000).toFixed(1)} s`, 'plain') : pill('Auto call off', 'plain'),
      st.startYellow ? pill('Start under yellow', 'pace') : '',
      st.pit !== null ? pill(`Pit limit ${st.pit} %`, 'plain') : '',
      st.push !== 'off' ? pill(`Push-to-pass · field ${st.pushField} %`, 'plain') : '',
      ...st.offTrack.map(o =>
        o.pit
          ? pill(
              `Car ${o.num} lifted out of the pit lane`,
              'warn',
              'oXigen still sees it in the pit lane. Put it back in the pit lane and let it drive out, else its laps can go wrong.'
            )
          : pill(`Car ${o.num} off track ${Math.floor(o.ms / 1000)} s`, 'warn')
      )
    ].join('');
    const powers = [100, 90, 80, 70, 60]
      .map(
        v =>
          `<button type="button" class="btn sm${st.power === v ? ' on' : ''}" data-oxr="power" data-v="${v}" aria-pressed="${st.power === v}"${st.racing ? '' : ' disabled'}>${v}</button>`
      )
      .join('');
    const sw = (key: string, on: boolean, label: string, dis = false) =>
      `<label class="oxr-sw"><input type="checkbox" data-oxr="${key}"${on ? ' checked' : ''}${dis ? ' disabled' : ''}><span>${esc(label)}</span></label>`;
    const opts = cars.map(c => `<option value="${c.i}">Car ${c.num} · ${esc(c.name)}</option>`).join('');
    const sent = st.sent.length
      ? `<span class="muted">Driving to the pit lane: ${st.sent.map(i => esc(`car ${num(i)}`)).join(', ')}</span>`
      : '';
    const held = (st.held || [])
      .map(h =>
        h.leaving
          ? `<span class="muted">Car ${num(h.i)} leaves the pit lane</span><button type="button" class="btn sm" data-oxr="sendback" data-i="${h.i}" title="It is out of the pit lane, or it was lifted out: full speed again.">Full speed again</button>`
          : `<button type="button" class="btn sm primary" data-oxr="letgo" data-i="${h.i}">Let car ${num(h.i)} go</button><small class="muted">stopped in the pit lane</small>`
      )
      .join('');
    const bring = st.bringIn.on
      ? `<button type="button" class="btn danger" data-oxr="bringstop">Stop the cars</button><span class="muted">The cars drive themselves in at ${st.bringPct} % and turn into the pit lane.</span>`
      : st.bringIn.can
        ? `<button type="button" class="btn primary" data-oxr="bring">Bring the cars in</button><span class="muted">${st.bringIn.onTrack} on track · each drives itself at ${st.bringPct} % and turns into the pit lane.</span>`
        : '';
    return `<div class="oxr-rc" role="group" aria-label="oXigen race rules"><div class="oxr-pills">${pills}</div>
<div class="oxr-line"><span class="oxr-lbl">Track power</span>${powers}<button type="button" class="btn sm" data-oxr="power" data-v=""${st.power === st.setPower || !st.racing ? ' disabled' : ''}>Back to ${st.setPower} %</button>
${sw('auto', st.auto.on, `Automatic call (${(st.auto.ms / 1000).toFixed(1)} s)`, !st.auto.ms)}${sw('lanebuttons', !st.laneButtons, 'Lock the lane-change buttons')}</div>
<div class="oxr-line"><span class="oxr-lbl">Car</span><select data-oxr="car" aria-label="Car">${opts}</select><button type="button" class="btn sm" data-oxr="send"${st.racing ? '' : ' disabled'}>Send to the pit lane</button><button type="button" class="btn sm" data-oxr="sendback">Back to the driver</button>
<label class="oxr-num" title="A car sent to the pit lane drives itself at this speed, and no faster. A change works at once, also for a car on its way.">Drives in at <input type="number" min="5" max="100" step="1" data-oxr="sendpct" value="${st.sendPct}" aria-label="Speed of a car sent to the pit lane (%)"${st.racing ? '' : ' disabled'}> %</label>
<label class="oxr-num">Pit-lane speed <input type="number" min="5" max="100" step="5" data-oxr="carpit" placeholder="${st.pit ?? 'race'}" aria-label="Pit-lane speed of this car (%)"> %</label><button type="button" class="btn sm" data-oxr="carpitset">Set</button>${sent}</div>
${held ? `<div class="oxr-line">${held}</div>` : ''}${bring ? `<div class="oxr-line">${bring}</div>` : ''}</div>`;
  }

  // ---- the widgets (Layout Editor, oXigen Race Rules) ----
  /** Track Rules: the race-wide rules as every screen sees them (race log) */
  function rulesCardHtml(eng: Eng) {
    const s = stateOf(eng);
    if (!s.on) return '<div class="oxw oxw-none">No oXigen race rules in this race</div>';
    const row = (k: string, v: string, tone = '') =>
      `<div class="oxw-row${tone ? ' ' + tone : ''}"><span>${esc(k)}</span><b>${esc(v)}</b></div>`;
    return `<div class="oxw">${[
      row(
        'Lane changes',
        s.lanes === 'locked' ? (s.lanesWhy === 'buttons' ? 'Buttons off' : 'Locked') : 'Free',
        s.lanes === 'locked' ? 'lock' : ''
      ),
      row('Track power', `${s.power} %`, s.power < 100 ? 'warn' : ''),
      row('Automatic call', s.auto && s.auto.on ? `${(s.auto.ms / 1000).toFixed(1)} s` : 'Off'),
      s.pit !== null ? row('Pit limit', `${s.pit} %`) : '',
      s.push ? row('Push-to-pass', `field ${s.push.field} %`) : '',
      s.startYellow ? row('Start', 'Under yellow', 'pace') : '',
      s.bringIn ? row('After the flag', 'Bringing the cars in', 'pace') : ''
    ].join('')}</div>`;
  }
  /** Push-to-Pass of a car: pushing now (seconds left), the pushes left (button), or held at the field's cap */
  function pushHtml(eng: Eng, c: SF.Car | null | undefined, now?: number) {
    const s = stateOf(eng);
    if (!s.push || !c) return '<div class="oxw oxw-none">No push-to-pass</div>';
    const d = c.dev || ({} as SF.CarDevice),
      left = Number.isFinite(d.push) ? (d.push as number) : 0;
    void now;
    if (s.push.mode === 'kers') return kersHtml(eng, c);
    const big = left > 0 ? `<b class="oxw-push on">PUSH ${left} s</b>` : `<b class="oxw-push">${s.push.field} %</b>`;
    const charges =
      s.push.mode === 'button' && Number.isFinite(d.pushes)
        ? `<span class="oxw-charges">${Array.from({ length: Math.min(12, (d.pushes as number) || 0) }, () => '<i></i>').join('')}<small>${d.pushes} left</small></span>`
        : `<small>${s.push.mode === 'gap' ? 'within a second at the line' : ''}</small>`;
    return `<div class="oxw oxw-p2p">${big}${charges}</div>`;
  }
  /** KERS: how full it is and what it does now. bar: its charge, or what is left of the push */
  function kersNow(s: ReturnType<typeof stateOf>, c: SF.Car | null | undefined) {
    const d = c && c.dev;
    if (!d || !s.push || s.push.mode !== 'kers' || !Number.isFinite(d.kers)) return null;
    const left = Number(d.push) > 0 ? Number(d.push) : 0,
      pct = Number(d.kers);
    return left
      ? { key: 'on', text: `BOOST ${left} s`, bar: Math.min(100, (left / (s.push.secs || left)) * 100) }
      : pct >= 100
        ? { key: 'full', text: 'READY', bar: 100 }
        : { key: 'load', text: `${pct} %`, bar: pct };
  }
  const kersBar = (k: { key: string; bar: number }) =>
    `<span class="krs-bar ${k.key}"><span style="width:${Math.round(k.bar)}%"></span></span>`;
  const NO_KERS = '<div class="oxw oxw-none">No KERS in this race</div>';
  /** the KERS widget of one car */
  function kersHtml(eng: Eng, c: SF.Car | null | undefined) {
    const k = kersNow(stateOf(eng), c);
    return k ? `<div class="oxw krs-c"><b class="krs-t ${k.key}">${k.text}</b>${kersBar(k)}</div>` : NO_KERS;
  }
  /** the KERS widget of every car */
  function kersTowerHtml(eng: Eng, opt?: { rows?: unknown } | null) {
    const s = stateOf(eng),
      max = Math.max(1, Math.min(39, Math.round(Number(opt?.rows)) || 8));
    const rows = (((eng && eng.cars) || []) as (SF.Car | null)[]).flatMap((c: SF.Car | null, i: number) => {
      const k = kersNow(s, c);
      return k
        ? [
            `<div class="krs-r"><span class="car-roundel" data-car="${i + 1}"></span><span class="krs-n">${esc(c!.driverName || 'Car ' + (i + 1))}</span>${kersBar(k)}<b class="krs-t ${k.key}">${k.text}</b></div>`
          ]
        : [];
    });
    return rows.length ? `<div class="oxw krs">${rows.slice(0, max).join('')}</div>` : NO_KERS;
  }
  /** Car Rules of a car: the INFO word, the pit limiter in the pit lane, a slow-down penalty, sent to the pit lane */
  function carHtml(eng: Eng, c: SF.Car | null | undefined) {
    if (!c) return '<div class="oxw oxw-none">–</div>';
    const s = stateOf(eng),
      d = c.dev,
      inf = info(d, c.blockAt !== null && c.blockAt !== undefined),
      rs = c.ruleSlow,
      chips: string[] = [];
    if (inf.text) chips.push(`<span class="oxw-chip ${inf.key}">${esc(inf.text)}</span>`);
    if (s.pit !== null && (inf.key === 'pit' || (d && d.pit))) chips.push(`<span class="oxw-chip lim">LIM ${s.pit} %</span>`);
    if (rs && rs.src === 'penalty')
      chips.push(`<span class="oxw-chip slow">Slow ${rs.pct} %${rs.left ? ` · ${rs.left} lap${rs.left === 1 ? '' : 's'}` : ''}</span>`);
    return `<div class="oxw oxw-car">${chips.join('') || '<span class="oxw-chip">–</span>'}</div>`;
  }
  /** the {variables} of the custom text widgets */
  function raceVars(eng: Eng) {
    const s = stateOf(eng);
    return {
      oxlanes: s.on ? (s.lanes === 'locked' ? 'Lanes locked' : 'Lanes free') : '',
      oxpower: s.on ? `${s.power} %` : ''
    };
  }
  function laneVars(c: SF.Car | null | undefined) {
    const d = c && c.dev;
    return {
      kers:
        d && Number.isFinite(d.kers) ? (Number(d.push) > 0 ? `BOOST ${d.push} s` : Number(d.kers) >= 100 ? 'READY' : `${d.kers} %`) : '',
      oxinfo: info(d, !!c && c.blockAt !== null && c.blockAt !== undefined).text,
      oxpush: d && Number(d.push) > 0 ? `PUSH ${d.push} s` : ''
    };
  }
  /** a lap's device marks for the lap list (O17 short lap, R11 controller reset) */
  function lapMarks(c: SF.Car | null | undefined, n: number) {
    const out: [string, string][] = [];
    if (!c) return out;
    if ((c.oxShort || []).includes(n)) out.push(['flag', 'Holds a short lap (oXigen)']);
    if ((c.oxReset || []).includes(n)) out.push(['flag', 'Controller reset: no lap time (oXigen)']);
    return out;
  }

  const api = {
    options,
    value,
    minSpeed,
    raceState,
    pushAtLine,
    pushersAtLine,
    kersOf,
    slowOf,
    info,
    stateOf,
    rcHtml,
    rulesCardHtml,
    pushHtml,
    kersHtml,
    kersTowerHtml,
    carHtml,
    raceVars,
    laneVars,
    lapMarks
  };
  root.OxigenRules = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var OxigenRules: typeof OxigenRulesLib;
