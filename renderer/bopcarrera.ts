// Race systems rework, BC2 (docs/previews/race-systems-bop-classes-endurance.html, section 2, "Carrera · between heats: Program the field"):
// Carrera has no live speed per car, so Balance of Power sets the speed levels between heats. Grid suggests a level for every car from the last
// heat's clean pace (the laps the incident ledger does not call unclean: no slow Check Lanes sector, no pit lane), about 3.5 % of lap time a
// speed level (as garage.ts's championship BoP, C4), and one button programs the whole field, one car after the other, as Program the field does
// (carreraui.ts program: never while a race runs; the break between heats is no race). Rookie protection (BC3) on Carrera rides along: a rookie
// whose heat had no more than 1 deslot goes up one level, up to the Club level. Pure: the plan and its card; race.ts draws it in the break.
// BC4 on Carrera: the classes of a Multi-Class System that have a Carrera speed value (multiclass.ts, car.classCap.cu) are programmed at the
// start: a card on Race Control before the start, one button (classPlan, classCardHtml).
const BopCarreraLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  'use strict';
  const esc = (s: unknown) =>
    String(s ?? '').replace(/[&<>"]/g, c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }) as Record<string, string>)[c]);
  /** about this much lap time a speed level (garage.ts BOP_PCT_PER_LEVEL) */
  const PCT_PER_LEVEL = 3.5;
  /** (review FS3) the speed level (1-10) of each driver level's preset: garage.ts FIELD_PRESETS gives speed values (kid 6, rookie 8, club 10,
   * pro 13), the Control Unit's level table makes them levels (5, 6, 7, 9). The card works in levels and writes values by the level table */
  const PRESET_SPEED: Record<string, number> = { kid: 6, rookie: 8, club: 10, pro: 13 };
  const CPl = (): typeof CarreraProtocolLib | null =>
    (typeof module !== 'undefined' ? require!('./carreraprotocol.js') : root.CarreraProtocol) || null;
  // (made when first asked: in the page carreraprotocol.js is loaded after this file)
  let presetMemo: Record<string, number> | null = null;
  const presets = (): Record<string, number> =>
    presetMemo || (presetMemo = Object.fromEntries(Object.entries(PRESET_SPEED).map(([k, v]) => [k, CPl()!.levelOfValue(v, 'speed')])));
  /** the Club level, the most a rookie climbs to */
  const club = () => presets().club;
  const IL = (): typeof IncidentLedgerLib | null =>
    (typeof module !== 'undefined' ? require!('./incidentledger.js') : root.IncidentLedger) || null;
  const RK = (): typeof RookieLib | null => (typeof module !== 'undefined' ? require!('./rookie.js') : root.Rookie) || null;
  const median = (v: number[]) => {
    const s = v.slice().sort((a, b) => a - b),
      m = Math.floor(s.length / 2);
    return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : null;
  };
  /** the clean pace of a car (ms, the median of its clean laps), null with fewer than 2 */
  function cleanPace(c: SF.Car | null | undefined) {
    if (!c || !Array.isArray(c.laps)) return null;
    const L = IL(),
      ok: number[] = [];
    c.laps.forEach((ms, k) => {
      if (!(ms > 0) || (c.bad && c.bad[k]) || (c.pitLaps || []).includes(k) || (c.invalid || []).includes(k)) return;
      if (L && L.notClean(c, k)) return;
      ok.push(ms);
    });
    return ok.length >= 2 ? median(ok) : null;
  }
  /** a car's speed level now (1-10): what was programmed in this event, else its driver level's preset, else the Club level */
  const levelNow = (c: SF.Car, known?: Record<string, number>) => {
    const a = Number(c.address) || c.lane + 1;
    if (known && Number.isInteger(known[a])) return known[a];
    const P = presets();
    return c.ccLevel && P[c.ccLevel.key] ? P[c.ccLevel.key] : club();
  };
  /**
   * The plan for the next heat from the cars of the last one: per car its clean pace, its level now and the suggested one, and why ('bop',
   * 'rookie' or ''). o.bop: Balance of Power is on; o.rookie: the rookie protection config (rookie.ts) or null; o.known: the levels written in
   * this event, by address; o.seat (review FS10): the address of a driver in the next heat (its seat there: Swap Seats moves the address with
   * the lane), null when it does not drive in it. Planned per driver: its level now, at its address of the last heat; written to its address
   * of the next one, whose level now is `at`
   */
  function plan(
    cars: SF.Car[] | null | undefined,
    o: { bop?: boolean; rookie?: unknown; known?: Record<string, number>; seat?: (c: SF.Car) => number | null | undefined } = {}
  ) {
    const list = (cars || []).filter(c => c && !c.virtualRival);
    const paces = list.map(cleanPace),
      mid = median(paces.filter((p): p is number => p !== null));
    return list.map((c, k) => {
      const now = levelNow(c, o.known),
        pace = paces[k],
        was = Number(c.address) || c.lane + 1,
        seat = o.seat ? o.seat(c) : was,
        address = Number.isInteger(seat) ? (seat as number) : 0,
        at = o.known && Number.isInteger(o.known[address]) ? o.known[address] : now,
        rk = RK();
      let to = now,
        why = '';
      if (rk && o.rookie && rk.isProtected(c)) {
        const n = IL() ? IL()!.deslotsSince(c).length : 0;
        to = rk.cuStep(now, n, club());
        why = to !== now ? 'rookie' : '';
      } else if (o.bop && pace !== null && mid) {
        const pct = (pace / mid - 1) * 100,
          change = Math.round(pct / PCT_PER_LEVEL) || 0;
        to = Math.min(10, Math.max(1, now + change));
        why = to !== now ? 'bop' : '';
      }
      return { i: k, lane: c.lane, address, name: c.driverName || '', pace, now, at, to, why };
    });
  }
  type Row = ReturnType<typeof plan>[number];
  /** the card of the break: the table and the buttons (data-cubop="go" programs the field, "keep" leaves the levels) */
  // (the number is the car of the next heat: the one that is programmed, as in the line-up above the card; – for a driver who sits out)
  function cardHtml(rows: Row[], o: { heat?: string; status?: string; busy?: boolean; C?: typeof CarsLib | null } = {}) {
    if (!rows.length) return '';
    const n = rows.filter(r => r.to !== r.at && r.address >= 1 && r.address <= 6).length;
    const s3 = (ms: number | null) => (ms !== null ? (ms / 1000).toFixed(2) : '–');
    return `<section class="stc cu-bop cu-field" data-cubop-card aria-label="Program the field"><div class="stc-h"><h3>Program the field</h3><small>${esc(o.heat ? 'before ' + o.heat : 'for the next heat')} · Carrera · from the clean pace of the last heat</small></div>
<table class="mini"><thead><tr><th>Car</th><th>Driver</th><th class="n">Clean pace</th><th class="n">Level now</th><th class="n">Suggested</th></tr></thead><tbody>${rows
      .map(
        r =>
          `<tr><td>${r.address < 1 ? '–' : o.C ? o.C.roundel(r.address - 1, null) : esc(r.address)}</td><td>${esc(r.name)}</td><td class="n">${s3(r.pace)}</td><td class="n">${r.now}</td><td class="n"><b>${r.to}</b>${r.to !== r.now ? ` <span class="hint">${r.to > r.now ? '+' : ''}${r.to - r.now}${r.why === 'rookie' ? ' · rookie, clean heat' : ''}</span>` : ''}</td></tr>`
      )
      .join(
        ''
      )}</tbody></table><div class="cu-bop-acts"><button type="button" class="btn primary" data-cubop="go"${!n || o.busy ? ' disabled' : ''}>Program ${n} car${n === 1 ? '' : 's'}</button><button type="button" class="btn ghost" data-cubop="keep">Keep the levels</button><span class="hint" role="status">${esc(o.status || 'One car at a time on the track, as Program the field does.')}</span></div></section>`;
  }
  /** (BC4) the cars whose class has a Carrera speed value: its speed value (0-15) and a brake level (1-10) from the class's brake % */
  function classPlan(cars: SF.Car[] | null | undefined) {
    return (cars || [])
      .filter(c => c && !c.virtualRival && c.classCap && Number.isInteger(c.classCap.cu))
      .map(c => ({
        lane: c.lane,
        address: Number(c.address) || c.lane + 1,
        name: c.driverName || '',
        cls: c.classCap!.name,
        speed: c.classCap!.cu as number,
        brake: Math.max(1, Math.min(10, Math.round((c.classCap!.brake || 100) / 10)))
      }));
  }
  type ClassRow = ReturnType<typeof classPlan>[number];
  /** (BC4) the card before the start: the classes' speed and brake per car, one button (data-cuclass="go"; "keep" leaves them) */
  function classCardHtml(rows: ClassRow[], o: { status?: string; busy?: boolean; C?: typeof CarsLib | null } = {}) {
    if (!rows.length) return '';
    const n = rows.filter(r => r.address >= 1 && r.address <= 6).length;
    return `<section class="stc cu-bop cu-class" data-cuclass-card aria-label="Program the classes"><div class="stc-h"><h3>Program the classes</h3><small>Carrera · each class its speed and brake, before the start</small></div>
<table class="mini"><thead><tr><th>Car</th><th>Driver</th><th>Class</th><th class="n">Speed</th><th class="n">Brake</th></tr></thead><tbody>${rows
      .map(
        r =>
          `<tr><td>${o.C ? o.C.roundel(r.lane, null) : esc(r.lane + 1)}</td><td>${esc(r.name)}</td><td>${esc(r.cls)}</td><td class="n">${r.speed}</td><td class="n">${r.brake} of 10</td></tr>`
      )
      .join(
        ''
      )}</tbody></table><div class="cu-bop-acts"><button type="button" class="btn primary" data-cuclass="go"${!n || o.busy ? ' disabled' : ''}>Program ${n} car${n === 1 ? '' : 's'}</button><button type="button" class="btn ghost" data-cuclass="keep">Keep the levels</button><span class="hint" role="status">${esc(o.status || 'One car at a time on the track.')}</span></div></section>`;
  }
  const api = {
    PCT_PER_LEVEL,
    PRESET_SPEED,
    /** the speed level of each driver level's preset (5, 6, 7, 9) */
    get PRESET() {
      return presets();
    },
    get CLUB() {
      return club();
    },
    cleanPace,
    levelNow,
    plan,
    cardHtml,
    classPlan,
    classCardHtml
  };
  root.BopCarrera = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var BopCarrera: typeof BopCarreraLib;
