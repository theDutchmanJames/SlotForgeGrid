// SlotForge Grid (phase 7): the ghost car and the pace car as every screen sees them. The ghost runs in virtualrival.ts, the Carrera pace car
// on the Control Unit (carrerarace.ts); what a screen knows of them is the race log (ghost-out, ghost-in, ghost-deslot, ghost-ontrack, ghost-lap,
// cu-pace-car, cu-pace) and the ghost's settings in the race's cfg, which a second screen gets as well (liveshare.ts). So the Live Race rows and
// the widgets read the log, never the device.
// Pure, tested in Node (tests/ghostview.test.ts).
const GhostViewLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  'use strict';
  type Ev = SF.RaceEvent & Record<string, unknown>;
  type Eng = {
    events?: SF.RaceEvent[];
    cfg?: { virtualRivals?: SF.VirtualRivalEntry[] };
    ghost?: {
      settings?: SF.GhostSettings;
      pace?: () => number;
      speed?: () => number;
      beaten?: () => { i: number; laps: number; driven: number }[];
    } | null;
    rivals?: SF.VirtualRivalCar[];
    cars?: SF.Car[];
    status?: string;
    flag?: string;
    elapsed?: (t: number) => number;
  };
  const VR = () =>
    (root.VirtualRival || (typeof module !== 'undefined' ? require!('./virtualrival.js') : null)) as typeof VirtualRivalLib | null;
  const CarsM = () => (root.Cars || (typeof module !== 'undefined' ? require!('./cars.js') : null)) as typeof CarsLib | null;
  const esc = (s: unknown) =>
    String(s ?? '').replace(/[&<>"]/g, c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }) as Record<string, string>)[c]);
  /** a lap time: 8.400, 1:02.345 */
  const fmt = (ms: number | null | undefined) => {
    if (ms === null || ms === undefined || !Number.isFinite(ms)) return '–';
    const m = Math.floor(ms / 60000),
      s = ((ms % 60000) / 1000).toFixed(3);
    return m ? m + ':' + s.padStart(6, '0') : s;
  };
  /** a difference: +0.312, −0.004 (a real minus sign) */
  const signed = (ms: number) => (ms < 0 ? '−' : '+') + (Math.abs(ms) / 1000).toFixed(3);
  /** a stretch of time: 0:42, 1:05:00 */
  const clock = (ms: number) => {
    const t = Math.max(0, Math.floor(ms / 1000)),
      h = Math.floor(t / 3600),
      m = Math.floor((t % 3600) / 60),
      x = String(t % 60).padStart(2, '0');
    return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`;
  };
  const WORDS: Record<string, string> = { beat: 'Beat the Ghost', pacer: 'Pacer', smart: 'Smart ghost' };
  const evs = (eng: Eng | null | undefined) => (eng && Array.isArray(eng.events) ? (eng.events as Ev[]) : []);
  const lastOf = (list: Ev[], types: string[]) => {
    for (let k = list.length - 1; k >= 0; k--) if (list[k] && types.includes(list[k].type)) return list[k];
    return null;
  };

  /** the ghost of the race (its settings), or null: the race's own (R.ghost), else the one in its cfg (a second screen) */
  function settings(eng: Eng | null | undefined): SF.GhostSettings | null {
    if (!eng) return null;
    if (eng.ghost && eng.ghost.settings) return eng.ghost.settings;
    const e = (eng.cfg && eng.cfg.virtualRivals ? eng.cfg.virtualRivals : []).find(x => x && x.profile && x.profile.ghost);
    return e ? e.profile.ghost! : null;
  }

  /** where the ghost is: 'wait' (before the start), 'on' (on track), 'stand' (it stands: a pause, a red flag), 'desl' (deslotted), 'in' (the
   * race is over) */
  function stateOf(eng: Eng | null | undefined): 'wait' | 'on' | 'stand' | 'desl' | 'in' {
    const list = evs(eng),
      io = lastOf(list, ['ghost-out', 'ghost-in']);
    if (!io) return 'wait';
    if (io.type === 'ghost-in') return 'in';
    const dl = lastOf(list, ['ghost-deslot', 'ghost-ontrack']);
    if (dl && dl.type === 'ghost-deslot' && list.indexOf(dl) > list.indexOf(io)) return 'desl';
    if (eng && (eng.status === 'paused' || eng.flag === 'red')) return 'stand';
    return 'on';
  }
  const STATE_WORDS = { wait: 'In', on: 'On track', stand: 'Stands', desl: 'Deslotted', in: 'In' };

  /** the ghost's laps: from the device (ghost-lap events), else its laps on the race clock (a virtual ghost, the rival car) */
  function laps(eng: Eng | null | undefined): number[] {
    const dev = evs(eng)
      .filter(x => x.type === 'ghost-lap' && Number(x.lapMs) > 0)
      .map(x => Number(x.lapMs));
    if (dev.length) return dev;
    const c = eng && Array.isArray(eng.rivals) ? eng.rivals.find(r => r && r.ghost) : null;
    return c ? c.laps.slice() : [];
  }

  /** the pace car of a Carrera Control Unit: out (cu-pace-car) and the race time it came out at (null: in) */
  function paceCar(eng: Eng | null | undefined) {
    const list = evs(eng),
      pc = lastOf(list, ['cu-pace-car']);
    return { out: !!(pc && pc.out), at: pc && pc.out ? pc.raceMs : null };
  }

  /** the real cars of the race (never the ghost or another rival) */
  const field = (eng: Eng | null | undefined) =>
    (eng && Array.isArray(eng.cars) ? eng.cars : []).filter(c => c && !c.virtualRival && !(c as SF.Car & { virtual?: boolean }).virtual);
  /** the drivers' best lap (the smart ghost follows it) */
  function fieldBest(eng: Eng | null | undefined) {
    const b = field(eng).reduce(
      (m, c) => (Number.isFinite(c.best) && (c.best as number) > 0 ? Math.min(m, c.best as number) : m),
      Infinity
    );
    return Number.isFinite(b) ? b : null;
  }
  /** the ghost's pace now (ms): a virtual ghost's from the race (R.ghost.pace); a ghost on a device from its last lap in the log (the race's own
   * pace is only known on the race computer): a pacer and Beat the Ghost keep their lap, the smart ghost moves to the drivers' best × % */
  function target(eng: Eng | null | undefined): number | null {
    const g = settings(eng);
    if (!g) return null;
    if (g.drive === 'virtual' && eng!.ghost && typeof eng!.ghost.pace === 'function') return eng!.ghost.pace();
    const l = lastOf(evs(eng), ['ghost-lap']);
    if (l && Number(l.paceMs) > 0) return Number(l.paceMs); // (the Carrera ghost car 7: the pace of its own laps)
    if (!l || g.format !== 'smart') return g.lapMs;
    const v = VR();
    return v ? v.smartPace(Number(l.targetMs) || g.lapMs, fieldBest(eng), g.pct) : Number(l.targetMs) || g.lapMs;
  }
  /** the race time of the ghost's last lap (ms on the race clock), null before its first */
  function total(eng: Eng | null | undefined): number | null {
    const l = lastOf(evs(eng), ['ghost-lap']);
    if (l) return Number(l.raceMs);
    const c = eng && Array.isArray(eng.rivals) ? eng.rivals.find(r => r && r.ghost) : null;
    return c && c.laps.length ? c.total : null;
  }
  /** the gap of the ghost to the leader: laps apart (+2 laps: the ghost is behind), else the time between their crossings of that lap */
  function gap(ghostLaps: number, ghostTotal: number | null, leaderLaps: number, leaderTotal: number | null) {
    const d = leaderLaps - ghostLaps;
    if (!ghostLaps && !leaderLaps) return { laps: 0, ms: null, text: '–' };
    if (d) return { laps: d, ms: null, text: `${d > 0 ? '+' : '−'}${Math.abs(d)} lap${Math.abs(d) === 1 ? '' : 's'}` };
    if (ghostTotal === null || leaderTotal === null) return { laps: 0, ms: null, text: '–' };
    return { laps: 0, ms: ghostTotal - leaderTotal, text: signed(ghostTotal - leaderTotal) };
  }
  /** the leader of the race: the most laps, then the first over the line */
  function leaderOf(eng: Eng | null | undefined) {
    return field(eng).reduce(
      (a: SF.Car | null, c) => (!a || c.laps.length > a.laps.length || (c.laps.length === a.laps.length && c.total < a.total) ? c : a),
      null
    );
  }
  function gapToLeader(eng: Eng | null | undefined) {
    const lead = leaderOf(eng);
    return gap(laps(eng).length, total(eng), lead ? lead.laps.length : 0, lead && lead.laps.length ? lead.total : null);
  }
  /** the speed the ghost is driven at: oXigen a minimum speed 0-127 (its safe ceiling), Carrera host throttle 0-15; null when SlotForge does not
   * know it (the Carrera ghost car 7: programmed on the Control Unit) or nothing drives it (a virtual ghost) */
  function speed(eng: Eng | null | undefined) {
    const g = settings(eng);
    if (!g || (g.drive !== 'oxigen' && g.drive !== 'throttle' && g.drive !== 'arcpro')) return null;
    const list = evs(eng),
      own = eng && eng.ghost && typeof eng.ghost.speed === 'function' && eng.ghost.settings ? eng.ghost.speed() : null;
    const ev =
      g.drive === 'oxigen'
        ? lastOf(list, ['ghost-speed'])
        : g.drive === 'arcpro'
          ? lastOf(list, ['arc-ghost-speed'])
          : lastOf(list, ['cu-ghost-throttle']);
    // (what the device was last sent, from the log, as every screen has it; the race's own number only before anything was sent)
    const v = ev ? Number(g.drive === 'throttle' ? ev.throttle : ev.speed) || 0 : own !== null ? own : 0;
    // (ARC Pro: the powerbase's power 0-63, drawn as oXigen's bar)
    return {
      value: v,
      max: g.drive === 'oxigen' ? 127 : g.drive === 'arcpro' ? 63 : 15,
      safe: g.safe,
      kind: g.drive === 'arcpro' ? 'oxigen' : g.drive
    };
  }
  const GL = () => (root.GhostLevel || (typeof module !== 'undefined' ? require!('./ghostlevel.js') : null)) as typeof GhostLevelLib | null;
  /** the Carrera ghost car 7: the level to program for its target (ghostlevel.ts), from its clean laps and what the track has learned; null for
   * any other ghost */
  function levelAdvice(eng: Eng | null | undefined) {
    const g = settings(eng),
      L = GL();
    return g && g.drive === 'cu' && L ? L.ofRace(g, evs(eng), g.lapMs) : null;
  }
  /** the Carrera ghost car 7: the advice in words (the widget's footer, the race's notice): '' while it is timed */
  function hint(eng: Eng | null | undefined) {
    const L = GL();
    return L ? L.noticeText(levelAdvice(eng)) : '';
  }
  /** the pace car's lap times: the time between two of its crossings of the line (cu-pace, the Control Unit's clock) */
  function paceLaps(list: { type: string; cuMs?: unknown }[]) {
    const at = list.filter(x => x && x.type === 'cu-pace' && Number.isFinite(Number(x.cuMs))).map(x => Number(x.cuMs));
    const out: number[] = [];
    for (let k = 1; k < at.length; k++) {
      const d = at[k] - at[k - 1];
      if (d > 0 && d < 600000) out.push(d); // (a reset clock or a long gap is no lap)
    }
    return out;
  }
  /** the leader's lap at a race time (the laps it had finished then, plus the one it was on) */
  function lapAt(c: SF.Car | null, raceMs: number) {
    if (!c) return 0;
    let t = 0,
      n = 0;
    for (const l of c.laps) {
      t += l;
      if (t > raceMs) break;
      n++;
    }
    return n + 1;
  }
  /** the Carrera pace car now: out or in, how long, its laps since it came out, its last lap, and the leader's lap it came out on */
  function paceNow(eng: Eng | null | undefined, now: number) {
    const list = evs(eng),
      pc = lastOf(list, ['cu-pace-car']),
      out = !!(pc && pc.out),
      since = pc ? list.slice(list.indexOf(pc) + 1) : list;
    const crossings = since.filter(x => x.type === 'cu-pace'),
      lapsOut = paceLaps(crossings),
      el = eng && typeof eng.elapsed === 'function' ? eng.elapsed(now) : now;
    return {
      out,
      flag: pc ? String(pc.flag || '') : '',
      outFor: out && pc ? Math.max(0, el - pc.raceMs) : null,
      laps: out ? lapsOut.length : 0,
      last: (out ? lapsOut : paceLaps(list)).slice(-1)[0] ?? null,
      leaderLap: out && pc ? lapAt(leaderOf(eng), pc.raceMs) : null,
      seen: !!pc || crossings.length > 0
    };
  }
  /** oXigen has no pace car: under yellow the dongle holds every car at the pace speed (oxigen-pace) */
  function oxPace(eng: Eng | null | undefined, now: number) {
    const p = lastOf(evs(eng), ['oxigen-pace']),
      el = eng && typeof eng.elapsed === 'function' ? eng.elapsed(now) : now;
    return p ? { on: !!p.on, speed: Number(p.speed) || 0, since: p.on ? Math.max(0, el - p.raceMs) : null } : null;
  }
  /** the laps a car beat the ghost on: shared with the car (car.ghostBeat), else the race's own count */
  function beatOf(eng: Eng | null | undefined, c: SF.Car) {
    if (c.ghostBeat) return c.ghostBeat;
    const i = eng && Array.isArray(eng.cars) ? eng.cars.indexOf(c) : -1,
      b = eng && eng.ghost && typeof eng.ghost.beaten === 'function' ? eng.ghost.beaten().find(x => x.i === i) : null;
    return b ? { laps: b.laps, driven: b.driven, recent: '' } : null;
  }
  /** the field against the ghost, by best lap: each car's best, its difference to the ghost's pace now, and the laps it beat the ghost on */
  function tower(eng: Eng | null | undefined) {
    const tgt = target(eng);
    return field(eng)
      .map(c => ({ c, best: Number.isFinite(c.best) && (c.best as number) > 0 ? (c.best as number) : null }))
      .sort((a, b) => (a.best ?? Infinity) - (b.best ?? Infinity) || a.c.lane - b.c.lane)
      .map(x => ({ ...x, delta: x.best !== null && tgt !== null ? x.best - tgt : null, beat: beatOf(eng, x.c) }));
  }
  /** one car against the ghost: its last lap minus the ghost's pace now */
  function deltaOf(eng: Eng | null | undefined, c: SF.Car | null | undefined) {
    const tgt = target(eng);
    if (!c || tgt === null) return null;
    const last = c.laps && c.laps.length ? c.laps[c.laps.length - 1] : null;
    return { last, delta: last !== null ? last - tgt : null, target: tgt, beat: beatOf(eng, c) };
  }

  // ---- the widgets (design preview "Ghost car and pace car widgets", option A of each) ----
  const roundel = (g: SF.GhostSettings | null) =>
    `<span class="car-roundel ghost" data-car="${g && g.drive === 'cu' ? 7 : g && (g.drive === 'throttle' || g.drive === 'arcpro') ? g.id : 'G'}"></span>`; // (oXigen: G, the controller is named in the words)
  const PILL: Record<string, [string, string]> = {
    wait: ['in', 'In'],
    on: ['on', 'On track'],
    stand: ['stand', 'Stands'],
    desl: ['desl', 'Deslotted'],
    in: ['in', 'In']
  };
  const card = (o: {
    roundel: string;
    name: string;
    sub: string;
    pill: [string, string];
    nums: [string, string][];
    foot: string;
    lv?: boolean;
  }) =>
    `<div class="gc"><div class="gc-head">${o.roundel}<div class="gc-name"><b>${esc(o.name)}</b><small>${esc(o.sub)}</small></div><span class="gw-pill ${o.pill[0]}">${esc(o.pill[1])}</span></div><div class="gc-nums">${o.nums
      .map(([k, v]) => `<div><span class="gw-k">${esc(k)}</span><span class="gw-n">${v}</span></div>`)
      .join('')}</div><div class="gc-foot${o.lv ? ' gc-lv' : ''}">${o.foot}</div></div>`;
  const none = (text: string) => `<div class="gc gc-none"><span>${esc(text)}</span></div>`;
  /** the Ghost car widget: its state, target, last lap and laps (or its gap to the leader), and what drives it */
  function ghostCardHtml(eng: any, now: number, opt: Record<string, unknown> = {}) {
    // any: the race engine (its events, cfg, cars and ghost are read)
    if (opt.car === 'pace') return paceCardHtml(eng, now);
    const g = settings(eng);
    if (!g) return none('No ghost car in this race');
    const l = laps(eng),
      last = l.length ? l[l.length - 1] : null,
      tgt = g.drive === 'cu' ? g.lapMs : target(eng), // (the Carrera ghost car 7: the lap the setup asks for, beside the one it drives)
      st = stateOf(eng);
    const lastLap = lastOf(evs(eng), ['ghost-lap']),
      aimed = lastLap ? Number(lastLap.targetMs) : tgt; // (the last lap against the target it aimed at)
    const third: [string, string] = opt.third === 'gap' ? ['Gap', esc(gapToLeader(eng).text)] : ['Laps', String(l.length)];
    // (ghost speed level) the Carrera ghost car 7: its level; once there is advice the median of its laps at that level stands for its last lap
    const lv = g.drive === 'cu' ? levelAdvice(eng) : null,
      median = lv && lv.advice.kind !== 'none' && lv.advice.nowLap ? lv.advice.nowLap : null;
    const shown = median !== null ? Math.round(median) : last,
      dd = shown !== null && aimed ? shown - aimed : null;
    const drive =
      g.drive === 'cu'
        ? `ghost car 7 · level ${lv && lv.level !== null ? lv.level : '?'}`
        : g.drive === 'oxigen'
          ? 'controller ' + g.id
          : g.drive === 'throttle'
            ? `Carrera car ${g.id}, host throttle`
            : g.drive === 'arcpro'
              ? `ARC Pro car ID ${g.id}, driven by the powerbase`
              : 'virtual, on the race clock';
    let foot = '';
    const sp = speed(eng);
    if (g.drive === 'cu') foot = GL() ? GL()!.footHtml(lv) : '<span>Speed: set on the Control Unit</span>';
    else if (sp && sp.kind === 'oxigen') {
      const w = Math.round((sp.value / sp.max) * 1000) / 10,
        c = Math.round((sp.safe / sp.max) * 1000) / 10;
      foot = `<span class="gc-speed"><span class="gw-k">Speed</span><span class="gc-bar"><span style="width:${w}%"></span><i style="left:${c}%" title="Safe ceiling ${sp.safe}"></i></span><span class="gc-v">${sp.value}</span><span>/ ${sp.max} · ceiling ${sp.safe}</span></span>`;
    } else if (sp && sp.kind === 'throttle') {
      foot = `<span class="gc-speed"><span class="gw-k">Throttle</span><span class="gc-seg">${Array.from({ length: 15 }, (_, i) => `<i${i < sp.value ? ' class="on"' : ''}></i>`).join('')}</span><span class="gc-v">${sp.value}</span><span>/ 15${sp.value ? '' : ' · stands'}</span></span>`;
    } else foot = '<span>Laps on the race clock: no car drives it</span>';
    return card({
      roundel: roundel(g),
      name: 'Ghost car',
      sub: `${WORDS[g.format] || ''}${g.format === 'smart' ? ` (${g.pct} %)` : ''} · ${drive}`,
      pill: PILL[st],
      nums: [
        ['Target', fmt(tgt)],
        [
          median !== null ? 'Last (median)' : 'Last',
          fmt(shown) + (dd !== null ? ` <span class="gw-d ${dd < 0 ? 'up' : 'down'}">${signed(dd)}</span>` : '')
        ],
        third
      ],
      foot,
      lv: g.drive === 'cu'
    });
  }
  /** the same widget for the pace car: the Carrera pace car (8) out or in, or the oXigen pace speed under yellow */
  function paceCardHtml(eng: any, now: number) {
    // any: the race engine (its events and cars are read)
    const ox = oxPace(eng, now),
      kind = (eng && Array.isArray(eng.cars) ? eng.cars : []).find((c: SF.Car) => c && c.dev)?.dev?.kind;
    if (ox || kind === 'oxigen') {
      const on = !!(ox && ox.on),
        sp = ox ? ox.speed : 0;
      return card({
        roundel: '<span class="car-roundel pace" data-car="P"></span>',
        name: 'Pace speed',
        sub: `oXigen${on ? ' · yellow flag' : ''} · every car`,
        pill: on ? ['out', 'Active'] : ['in', 'Off'],
        nums: [
          ['Cap', ox ? Math.round((sp / 255) * 100) + ' %' : '–'],
          ['Dongle', ox ? `${sp} / 255` : '–'],
          ['Since', on && ox!.since !== null ? clock(ox!.since) : '–']
        ],
        foot: '<span>oXigen has no pace car: under yellow the dongle holds every car at the pace speed.</span>'
      });
    }
    const p = paceNow(eng, now);
    if (!p.seen && (root.DeviceFacts || require!('./devicefacts.js')).of(kind).paceCar !== 'key') return none('No pace car in this race');
    const flag = p.flag === 'yellow' ? ' · yellow flag' : p.flag === 'red' ? ' · red flag' : '';
    return card({
      roundel: '<span class="car-roundel pace" data-car="8"></span>',
      name: 'Pace car',
      sub: `Carrera pace car (8)${p.out ? flag : ''}`,
      pill: p.out ? ['out', 'Out'] : ['in', 'In'],
      nums: [
        ['Out for', p.outFor !== null ? clock(p.outFor) : '–'],
        ['Last lap', fmt(p.last)],
        ['Laps out', String(p.laps)]
      ],
      foot: p.out
        ? `<span>Out since the leader's lap ${p.leaderLap}</span>`
        : '<span>Comes out under a yellow or red flag, a pause or with the power off</span>'
    });
  }
  /** Ghost vs the field: a timing tower of the drivers' best laps against the ghost's pace, the difference, and how often they beat it */
  function towerHtml(eng: any, opt: Record<string, unknown> = {}) {
    // any: the race engine (its events, cfg, cars and ghost are read)
    const g = settings(eng);
    if (!g) return none('No ghost car in this race');
    const rows = tower(eng),
      tgt = target(eng),
      max = Math.max(1, Math.min(39, Number(opt.rows) || 6)),
      lap = field(eng).reduce((m, c) => Math.max(m, c.laps.length), 0),
      fast = rows.find(r => r.best !== null);
    const C = CarsM();
    const row = (r: (typeof rows)[number], k: number) =>
      `<div class="gt-row${r.delta !== null && r.delta < 0 ? ' beat' : ''}"><span class="p">${k + 1}</span>${C ? C.roundel(r.c.lane) : ''}<b>${esc(r.c.driverName || 'Car ' + (r.c.lane + 1))}</b><span class="t">${fmt(r.best)}</span><span class="c">${r.delta === null ? '' : `<span class="gw-d ${r === fast ? 'best' : r.delta < 0 ? 'up' : 'down'}">${signed(r.delta)}</span>`}</span><span class="bt">${g.format === 'pacer' || !r.beat ? '–' : `<b>${r.beat.laps}</b>/${r.beat.driven}`}</span></div>`;
    return `<div class="gt"><div class="gt-row hd"><span></span><span></span><span>${esc(WORDS[g.format] || '')} · lap ${lap}</span><span>Best</span><span>vs ghost</span><span>Beaten</span></div><div class="gt-row ghost"><span class="p">–</span>${roundel(g)}<b>Ghost car <span class="gt-tg">${g.drive === 'cu' ? 'laps in' : 'target'}</span></b><span class="t">${fmt(tgt)}</span><span class="c"></span><span class="bt"></span></div>${rows
      .slice(0, max)
      .map(row)
      .join('')}</div>`;
  }
  /** You vs the ghost: one car's last lap minus the ghost's pace, a bar per lap (green: beaten) and the laps beaten */
  function deltaHtml(eng: any, c: SF.Car | null | undefined) {
    // any: the race engine (its events, cfg, cars and ghost are read)
    if (!settings(eng)) return none('No ghost car');
    const d = deltaOf(eng, c);
    if (!d) return none('No ghost car');
    const b = d.beat,
      bars = b && b.recent ? b.recent.split('') : [];
    return `<div class="yd"><div class="yd-big${d.delta === null ? '' : d.delta < 0 ? ' up' : ' down'}">${d.delta === null ? '–' : signed(d.delta)}</div><div><div class="yd-beat">${bars.map(x => `<i${x === '1' ? ' class="y"' : ''}></i>`).join('')}</div><div class="yd-foot"><span>Last <b>${fmt(d.last)}</b></span><span>Beaten <b>${b ? `${b.laps}/${b.driven}` : '–'}</b></span></div></div></div>`;
  }

  /** the {variables} of the custom text widgets (Widget Builder): the race's ghost and pace car */
  function raceVars(eng: any, now: number) {
    // any: the race engine (its events, cfg, cars and ghost are read)
    const g = settings(eng),
      l = laps(eng),
      p = paceNow(eng, now),
      ox = oxPace(eng, now);
    return {
      ghosttarget: g ? fmt(target(eng)) : '–',
      ghostlast: g && l.length ? fmt(l[l.length - 1]) : '–',
      ghostlaps: g ? String(l.length) : '–',
      ghostgap: g ? gapToLeader(eng).text : '–',
      ghoststate: g ? PILL[stateOf(eng)][1] : '',
      pacecar: ox ? (ox.on ? 'Pace speed' : '') : p.out ? 'Pace car out' : ''
    };
  }
  /** the {variables} of one car against the ghost */
  function laneVars(eng: any, c: SF.Car | null | undefined) {
    // any: the race engine (its events, cfg, cars and ghost are read)
    const d = settings(eng) ? deltaOf(eng, c) : null;
    return {
      ghostdelta: d && d.delta !== null ? signed(d.delta) : '–',
      ghostbeaten: d && d.beat ? `${d.beat.laps}/${d.beat.driven}` : '–'
    };
  }

  const api = {
    raceVars,
    laneVars,
    WORDS,
    STATE_WORDS,
    settings,
    stateOf,
    laps,
    paceCar,
    fmt,
    signed,
    clock,
    fieldBest,
    target,
    total,
    gap,
    gapToLeader,
    speed,
    hint,
    levelAdvice,
    paceLaps,
    paceNow,
    oxPace,
    beatOf,
    tower,
    deltaOf,
    ghostCardHtml,
    towerHtml,
    deltaHtml
  };
  root.GhostView = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var GhostView: typeof GhostViewLib;
