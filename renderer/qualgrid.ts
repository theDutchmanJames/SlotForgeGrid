// SlotForge Digital: the starting grid from qualifying on Home (docs/previews/qualifying-grid.html, option A). On a digital track every car
// changes lanes, so what a qualifying earns is a place on the grid, not a lane: P1 (pole) in front, the cars that did not qualify at the back.
// The grid is a line-up to follow at the track: it is shown on Home, on the second screen and read out by the announcer; the race itself has no
// grid (every car starts at the lights, the first crossing starts timing). Pure: the order and the HTML; landing.ts gives it what it knows.
const QualGridLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const esc = (s: unknown) =>
    String(s ?? '').replace(
      /[&<>"']/g,
      c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c]
    );
  const s3 = (ms: number | null | undefined) => (Number.isFinite(ms) && (ms as number) > 0 ? ((ms as number) / 1000).toFixed(3) : '');

  /** the grid: entrants (the rows of Home: their slot and driver, in the order they were entered), standings (the latest qualifying on this track:
   * driverId and best, in the order of the result), from: 'qual' (the order of the qualifying; the cars that did not qualify at the back, as
   * entered) or 'entered' (as entered). → [{ pos (1 = pole), slot, driverId, name, best (ms, or null), qualified }] */
  function order(
    entrants: { slot: number; driverId: string; name?: string }[],
    standings: { driverId: string; driverName?: string; best?: number | null }[] | null | undefined,
    from: string
  ): SF.QualGridSlot[] {
    const st = Array.isArray(standings) ? standings : [],
      rank = new Map<string, number>(),
      best = new Map<string, number | null>();
    st.forEach((x, i) => {
      if (!x || !x.driverId || rank.has(x.driverId)) return;
      rank.set(x.driverId, i);
      best.set(x.driverId, Number.isFinite(x.best) && (x.best as number) > 0 ? (x.best as number) : null);
    });
    const list = entrants.filter(e => e && e.driverId).map((e, i) => ({ ...e, i }));
    const sorted =
      from === 'entered'
        ? list
        : list.slice().sort((a, b) => {
            const ra = rank.has(a.driverId) ? rank.get(a.driverId)! : Infinity,
              rb = rank.has(b.driverId) ? rank.get(b.driverId)! : Infinity;
            return ra - rb || a.i - b.i;
          });
    return sorted.map((e, k) => ({
      pos: k + 1,
      slot: e.slot,
      driverId: e.driverId,
      name: e.name || '',
      best: best.has(e.driverId) ? best.get(e.driverId)! : null,
      qualified: rank.has(e.driverId)
    }));
  }
  // a place of the grid: P1 in gold, the roundel of the car, the driver and the best lap of the qualifying (or that the driver did not qualify)
  const slotHtml = (g: SF.QualGridSlot, roundel: (slot: number) => string) =>
    `<div class="qg-slot${g.pos === 1 ? ' p1' : ''}" data-grid-pos="${g.pos}"><span class="p">P${g.pos}</span>${roundel(g.slot)}<div class="qg-w"><b>${esc(g.name)}</b><small>${g.best ? s3(g.best) : g.qualified ? 'no lap' : 'did not qualify'}</small></div></div>`;
  /** the strip of Home: o = { grid, from, when (the qualifying's date in words), track, roundel } */
  function stripHtml(o: { grid: SF.QualGridSlot[]; from: string; when: string; track: string; roundel: (slot: number) => string }) {
    const q = o.from !== 'entered';
    return `<div class="qg" id="hm-grid" role="group" aria-label="Starting grid"><div class="qg-h"><b>Starting grid</b><small>${q ? `From Qualifying · ${esc(o.when)}${o.track ? ' · ' + esc(o.track) : ''}` : 'As entered'}</small><span class="qg-seg" role="group" aria-label="The order of the grid"><button type="button" class="btn" data-grid-from="qual" aria-pressed="${q}">From qualifying</button><button type="button" class="btn" data-grid-from="entered" aria-pressed="${!q}">As entered</button></span></div>${o.grid.length ? `<div class="qg-rows">${o.grid.map(g => slotHtml(g, o.roundel)).join('')}</div>` : '<p class="muted qg-none">Choose the drivers below: the grid follows the qualifying.</p>'}<div class="qg-foot"><span>Line the cars up behind the start line in this order: pole in front. The race still starts all cars at the lights.</span><button type="button" class="btn sm" id="clearqual">Clear qualifying result</button></div></div>`;
  }
  /** the second screen before the start: the grid big and read-only. o = { grid, race (the race in words), when, pole, roundel } */
  function bigHtml(o: { grid: SF.QualGridSlot[]; race: string; when: string; from: string; roundel: (slot: number) => string }) {
    const pole = o.grid[0];
    return `<div class="qg-big" role="group" aria-label="Starting grid"><div class="k">${esc(o.race)}</div><h3>Starting grid</h3><div class="qg-rows">${o.grid.map(g => slotHtml(g, o.roundel)).join('')}</div><div class="k qg-from">${o.from === 'entered' ? 'As entered' : `From the qualifying of ${esc(o.when)}${pole && pole.best ? ` · pole: ${esc(pole.name)}, ${s3(pole.best)}` : ''}`}</div></div>`;
  }
  /** a P badge on the row of a car (pos: its place on the grid) */
  const badge = (pos: number) => `<span class="gridpos${pos === 1 ? ' p1' : ''}" title="Grid position">P${pos}</span>`;
  const api = { order, stripHtml, bigHtml, badge, esc };
  root.QualGrid = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var QualGrid: typeof QualGridLib;
