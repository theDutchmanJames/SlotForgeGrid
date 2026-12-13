// The same held-pit controls on the race computer and the authenticated phone/second-screen director.
const PitHoldPanelLib = (function (root: any) {
  // any: the page's window or Node's globalThis, given its global by name
  const clock = (ms: number) => {
    const s = Math.ceil(Math.max(0, ms) / 1000);
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  };
  function build(
    host: HTMLElement | null,
    o: { send(lane: number, early: boolean): unknown; eng(): SF.Race | null | undefined; now(): number; phase(): string }
  ) {
    if (!host) return null;
    host.innerHTML =
      '<p class="muted">The car is held in the pit lane for its service. Its laps and pit signals are ignored during the stop. The Race Director can release at any time. Fuel already added is kept; unfinished tyre changes, repairs and penalties stay unfinished. Penalties add time after service.</p><div class="pit-hold-grid"></div>';
    const grid = host.querySelector('.pit-hold-grid'),
      rows = new Map<number, HTMLElement>();
    const make = (lane: number) => {
      const el = document.createElement('section');
      el.className = 'card pit-hold-card';
      el.innerHTML =
        '<strong class="pit-hold-who"></strong><span class="pit-hold-clock"></span><span class="pit-hold-status"></span><small class="muted pit-hold-work"></small><div class="pit-hold-buttons"><button class="btn primary pit-hold-release">Release car</button></div>';
      el.querySelector('.pit-hold-release').onclick = () => o.send(lane, false);
      grid.appendChild(el);
      return el;
    };
    const update = () => {
      const r = o.eng(),
        t = o.now();
      if (!r) return;
      const present = new Set(r.cars.map((c: SF.Car) => c.lane));
      rows.forEach((el, lane) => {
        if (!present.has(lane)) {
          el.remove();
          rows.delete(lane);
        }
      });
      r.cars.forEach((c: SF.Car, i: number) => {
        let el = rows.get(c.lane);
        if (!el) {
          el = make(c.lane);
          rows.set(c.lane, el);
        }
        const h = r.pitHoldOf(i, t) as ReturnType<typeof PitHold.view>,
          running = o.phase() === 'running' && !c.done;
        el.querySelector('.pit-hold-who').textContent = `Car ${c.lane + 1} · ${c.driverName || 'Driver'}`;
        el.querySelector('.pit-hold-clock').textContent = h ? clock(h.remaining) : '—';
        el.querySelector('.pit-hold-status').textContent = c.done
          ? 'Finished'
          : h
            ? h.text
            : c.blockAt !== null
              ? 'Confirming pit entry…'
              : c.pitRearm
                ? 'Leave the pit lane to rearm'
                : 'On track';
        el.querySelector('.pit-hold-work').textContent = h
          ? `${r.cfg.pitControl.seconds}s service${c.pitHold!.extraMs ? ' + ' + c.pitHold!.extraMs / 1000 + 's penalties' : ''}${o.phase() === 'paused' ? ' · Paused' : ''}`
          : '';
        el.querySelector('.pit-hold-release').disabled = !(running && h && h.canRelease);
        el.querySelector('.pit-hold-buttons').hidden = !h;
      });
    };
    update();
    return { update };
  }
  const api = { build, clock };
  root.PitHoldPanel = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var PitHoldPanel: typeof PitHoldPanelLib;
