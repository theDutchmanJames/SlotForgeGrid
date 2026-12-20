// SlotForge Grid: the Carrera Control Unit widgets (folder Carrera Control Unit of the Layout Editor), drawn from what every screen has: the
// cars with their device fields (car.dev, set by carrerarace.ts and sent to the second screens by liveshare.ts) and the race log. Never the
// device itself, so Live Race shows what the race computer shows.
// - CU Fuel Strategy (C2, docs/previews/carrera-extras.html section 2 option A): every car's fuel of 14, the drop per lap, the laps left and
//   the box call (Box now, Box in 3 laps, Refuelling 7 → 14, EMPTY · no laps, OK to the end)
// - Box Call (per car): the one car's call, large
// - Jump Start (C20): the Control Unit's lamps after a false start, and the car the Race Director named from the blinking one
// - Held Cars (C1, C21, the pit limiter): the cars host throttle holds still, drives through the pit lane, or a speed word slows
// Pure, tested in Node (tests/carreraview.test.ts).
const CarreraViewLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  'use strict';
  const FU = (): typeof CarreraFuelLib | null =>
    root.CarreraFuel || (typeof module !== 'undefined' ? (require!('./carrerafuel.js') as typeof CarreraFuelLib) : null);
  type Eng = { cars?: (SF.Car | null)[]; events?: SF.RaceEvent[]; status?: string } | null | undefined;
  const esc = (s: unknown) =>
    String(s ?? '').replace(/[&<>"]/g, c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }) as Record<string, string>)[c]);
  const LAMP = [1, 2, 4, 5, 3, 3]; // (the false starter's lamp per address 1-6 [FW §3.5])
  const cuCars = (eng: Eng) =>
    (eng && Array.isArray(eng.cars) ? eng.cars : [])
      .map((c, i) => ({ c, i }))
      .filter((x): x is { c: SF.Car; i: number } => !!x.c && !!x.c.dev && x.c.dev.kind === 'carrera');
  const nameOf = (c: SF.Car) => String(c.driverName || 'Car ' + (c.lane + 1));
  const CarsM = (typeof module !== 'undefined' ? require!('./cars.js') : root.Cars) as typeof CarsLib;
  const roundel = (c: SF.Car) => CarsM.roundel(c.lane); // (in the car's own colour: without it every car was blue)
  // 14 cells: the Control Unit's fuel scale
  const cells = (f: number) =>
    `<span class="cuw-cells${f === 0 ? ' crit' : f <= 3 ? ' low' : ''}">${Array.from({ length: 14 }, (_, k) => `<i class="${k < f ? 'f' : ''}"></i>`).join('')}</span>`;
  const callWords = (d: SF.CarDevice) => {
    const F = FU();
    return F ? F.words({ box: d.box || '', boxIn: d.boxIn ?? null, refuel: d.refuel ?? null }) : '';
  };

  /** CU Fuel Strategy: a row per car of the Control Unit's fuel; '' message when the race does not use it */
  function fuelHtml(eng: Eng, opt: { rows?: unknown } = {}) {
    const n = Math.max(1, Math.min(8, Number(opt.rows) || 6));
    const list = cuCars(eng)
      .filter(x => x.c.dev!.fuel !== null && x.c.dev!.fuel !== undefined)
      .slice(0, n);
    if (!list.length) return '<div class="cuw-none">The race does not use the fuel of the Control Unit.</div>';
    return `<div class="cuw-fuel">${list
      .map(({ c }) => {
        const d = c.dev!,
          f = d.fuel as number,
          sub = d.drop
            ? `${d.drop.toFixed(2)} a lap`
            : d.start !== null && d.start !== undefined
              ? `starts on ${d.start}/14`
              : 'measuring…';
        return `<div class="cuw-row">${roundel(c)}<div class="cuw-name"><b>${esc(nameOf(c))}</b><small>${esc(sub)}</small></div>${cells(f)}<span class="cuw-v">${f}/14</span><span class="cuw-v">${d.lapsLeft === null || d.lapsLeft === undefined ? '–' : d.lapsLeft + ' laps'}</span><span class="cuw-box ${esc(d.box || '')}">${esc(callWords(d) || '–')}</span></div>`;
      })
      .join('')}</div>`;
  }
  /** Box Call of one car */
  function boxHtml(c: SF.Car | null | undefined) {
    const d = c && c.dev && c.dev.kind === 'carrera' ? c.dev : null;
    if (!d || d.fuel === null || d.fuel === undefined) return '<div class="cuw-none">–</div>';
    const w = callWords(d) || 'OK';
    return `<div class="cuw-call ${esc(d.box || 'ok')}"><b>${esc(w)}</b><small>${d.fuel}/14${d.lapsLeft !== null && d.lapsLeft !== undefined ? ` · ${d.lapsLeft} laps of fuel` : ''}</small></div>`;
  }
  /** the last jump start of the race: when, and the car named (null: none in this race) */
  function jumpOf(eng: Eng) {
    const ev = (eng && Array.isArray(eng.events) ? eng.events : []) as (SF.RaceEvent & Record<string, unknown>)[];
    let at = -1;
    for (let k = ev.length - 1; k >= 0; k--)
      if (ev[k] && ev[k]!.type === 'cu-false-start') {
        at = k;
        break;
      }
    if (at < 0) return null;
    const named = ev.slice(at).find(e => e && e.type === 'cu-false-starter');
    const address = named && Number.isInteger(named.address) ? (named.address as number) : null;
    const go = ev.slice(at).some(e => e && e.type === 'cu-go');
    return { address, named: !!named, rule: named ? String(named.rule || '') : '', over: go, car: named ? (named.car as number) : -1 };
  }
  /** Jump Start: the five lamps, the blinking one once the car is named */
  function jumpHtml(eng: Eng) {
    const j = jumpOf(eng);
    if (!j || j.over) return '<div class="cuw-none">No jump start.</div>';
    const lamp = j.address ? LAMP[j.address - 1]! : 0;
    const lamps = `<span class="cuw-lamps">${[1, 2, 3, 4, 5].map(n => `<i class="${n === lamp ? 'blink' : ''}">L${n}</i>`).join('')}</span>`;
    const car =
      j.address && eng && Array.isArray(eng.cars) && j.car >= 0 && eng.cars[j.car]
        ? nameOf(eng.cars[j.car]!)
        : j.address
          ? 'car ' + j.address
          : '';
    return `<div class="cuw-jump"><b class="cuw-name0">Jump start</b>${lamps}<small>${j.named ? (j.address ? `${esc(car)} (lamp L${lamp})` : 'Nobody named') : 'Look at the blinking lamp of the Control Unit'}</small></div>`;
  }
  /** Held Cars: held still, driven through the pit lane, slowed */
  function holdHtml(eng: Eng) {
    const list = cuCars(eng).filter(x => x.c.dev!.held || x.c.dev!.limiter || x.c.dev!.slow);
    if (!list.length) return '<div class="cuw-none">Every car drives at its own speed.</div>';
    return `<div class="cuw-hold">${list
      .map(({ c }) => {
        const d = c.dev!,
          what = d.held ? `Held: ${d.held}` : d.limiter ? 'Pit limiter' : `Slowed to level ${d.slow}`;
        return `<div class="cuw-row">${roundel(c)}<b>${esc(nameOf(c))}</b><span class="cuw-tag${d.held ? ' stop' : ''}">${esc(what)}</span></div>`;
      })
      .join('')}</div>`;
  }
  const api = { fuelHtml, boxHtml, jumpOf, jumpHtml, holdHtml, LAMP };
  root.CarreraView = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var CarreraView: typeof CarreraViewLib;
