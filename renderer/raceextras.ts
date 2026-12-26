// SlotForge Grid: fuel, tyre changes and off-tracks on the race screen by themselves (docs/previews/race-screen-extras.html, version A; asked by
// a club that races oXigen at big events), and what the Race Director sees beside them on Race Control: the tick for a tyre change that was made
// by hand, and the radio link and the firmware of every car (oXigen).
//   - race.ts asks wanted() which columns the race needs, the built-in layouts (widgets.ts) make room for them, and of() fills car.rx, which
//     every screen gets (liveshare.ts); cellHtml() draws a cell of a row (the widget "raceextra") and of the leaderboard (dv_x…);
//   - tickHtml() and linkHtml() are Race Control's two boxes; missingHtml() names the cars that finished without their tyre changes.
const RaceExtrasLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  type Kind = 'fuel' | 'tyres' | 'offs';
  type Rx = NonNullable<SF.Car['rx']>;
  type LinkRow = { i: number; lost: number; power: number; ctl: string; car: string };
  type Who = { i: number; name: string; num: number; mark: string };
  const KINDS: Kind[] = ['fuel', 'tyres', 'offs'];
  const HEAD: Record<Kind, string> = { fuel: 'Fuel', tyres: 'Tyres', offs: 'Off-tracks' };
  const esc = (s: unknown) =>
    String(s ?? '').replace(
      /[&<>"']/g,
      c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c]!
    );
  /** the tyre changes every car must make (race setup; a race only: practice and qualifying ask for none) */
  function changesOf(setup: Record<string, unknown> | null | undefined) {
    if (!setup || setup.ofType === 'shootout' || !['race', 'heats', 'endurance'].includes(String(setup.sessionType || 'race'))) return 0;
    return Math.max(0, Math.min(20, Math.round(Number(setup.tyreChanges) || 0)));
  }
  /** the columns of this race (fuel: it races with fuel; mand: its Tyre Wear System asks for stops; offs: the device sees a car leave the slot) */
  function wanted(
    setup: Record<string, unknown> | null | undefined,
    o: { fuel?: boolean; mand?: boolean; offs?: boolean; changes?: number }
  ): Kind[] {
    return KINDS.filter(k =>
      k === 'fuel' ? !!o.fuel : k === 'tyres' ? !!o.mand || (o.changes ?? changesOf(setup)) > 0 : !!o.offs && setup?.offColumn !== 'off'
    );
  }
  /** what a car's cells say now. fuel: 0-1 of its tank, null without fuel; need/done: its tyre changes; low: the % that counts as low */
  function of(o: { fuel?: number | null; empty?: boolean; low?: number; done?: number; need?: number; offs?: number | null }): Rx {
    const r: Rx = {};
    if (o.fuel !== null && o.fuel !== undefined && Number.isFinite(o.fuel)) {
      r.f = o.empty ? 0 : Math.max(0, Math.min(100, Math.ceil(o.fuel * 100 - 1e-6)));
      if (r.f > 0 && r.f <= (o.low ?? 20)) r.low = true;
    }
    if (o.need) r.t = [Math.max(0, o.done || 0), o.need];
    if (o.offs !== null && o.offs !== undefined) r.o = o.offs;
    return r;
  }
  function cellHtml(kind: unknown, rx: Rx | null | undefined) {
    if (kind === 'tyres') {
      if (!rx?.t) return '–';
      const [done, need] = rx.t;
      return done >= need
        ? `<span class="rx-ok" title="Tyre changes: ${done} of ${need}">✓</span>`
        : `<span class="rx-todo" title="Tyre changes">${done} of ${need}</span>`;
    }
    if (kind === 'offs') return rx?.o === undefined ? '–' : String(rx.o);
    if (rx?.f === undefined) return '–';
    return rx.f <= 0
      ? '<span class="rx-fuel empty">Empty</span>'
      : `<span class="rx-fuel${rx.low ? ' low' : ''}"><i style="width:${rx.f}%"></i><b>${rx.f} %</b></span>`;
  }

  // ---- Race Control: the tyre changes ----
  function tickHtml(cars: (Who & { done: number })[], need: number) {
    if (!need || !cars.length) return '';
    const left = cars.filter(c => c.done < need).length;
    return `<div class="oxr-rc rx-box"><div class="rx-h"><b>Tyre changes</b><small class="muted">${left ? `${left} of ${cars.length} cars still to do` : 'Every car has done it'}. Click a car when its tyres are changed${need > 1 ? `, once for each of the ${need}` : ''}. A click too many starts again at 0.</small></div><div class="rx-ticks">${cars
      .map(
        c =>
          `<button type="button" class="btn sm rx-tick${c.done >= need ? ' on' : ''}" data-rx-tyre="${c.i}" aria-pressed="${c.done >= need}">${c.mark}<span>${esc(c.name)}</span><em>${c.done >= need ? '✓' : `${c.done} of ${need}`}</em></button>`
      )
      .join('')}</div></div>`;
  }
  /** the cars that finished without their changes, for the final check; a tick that was forgotten can still be given */
  function missingHtml(cars: { i: number; name: string; done: number }[], need: number) {
    const l = need ? cars.filter(c => c.done < need) : [];
    return l.length
      ? `<div class="dvnote warn"><span class="dvt">Tyres</span><b>${l.length === 1 ? 'A car has' : l.length + ' cars have'} not made the tyre change</b><p>You decide what happens. Was a tick forgotten? Give it here. ${l
          .map(c => `<button type="button" class="btn sm" data-rx-late="${c.i}">${esc(c.name)} · ${c.done} of ${need}</button>`)
          .join(' ')}</p></div>`
      : '';
  }

  // ---- Race Control: the radio link and the firmware (oXigen) ----
  const verOf = (v: string) => {
    const m = /^(\d+)\.(\d+)/.exec(v);
    return m ? Number(m[1]) * 1000 + Number(m[2]) : 0;
  };
  /** the firmware most have (as many of each: the newest), '' when none is known */
  function usual(list: string[]) {
    const n = new Map<string, number>();
    list.filter(Boolean).forEach(v => n.set(v, (n.get(v) || 0) + 1));
    return [...n].sort((a, b) => b[1] - a[1] || verOf(b[0]) - verOf(a[0]))[0]?.[0] || '';
  }
  function judge(rows: LinkRow[]) {
    const ctl = usual(rows.map(r => r.ctl)),
      car = usual(rows.map(r => r.car));
    return rows.map(r => {
      const oddCtl = !!r.ctl && r.ctl !== ctl,
        oddCar = !!r.car && r.car !== car,
        todo = [
          r.lost ? 'Weak radio link: check the batteries of its controller' : '',
          r.power ? 'Check its braids and wires' : '',
          oddCtl || oddCar ? `Other firmware than the rest (${[oddCtl ? ctl : '', oddCar ? car : ''].filter(Boolean).join(', ')})` : ''
        ].filter(Boolean);
      return { ...r, oddCtl, oddCar, todo };
    });
  }
  function linkHtml(rows: LinkRow[] | null | undefined, who: Who[], open: boolean) {
    if (!rows || !rows.length) return '';
    const l = judge(rows).filter(r => who.some(w => w.i === r.i)),
      bad = l.filter(r => r.todo.length).length;
    const td = (v: string | number, warn: boolean) => `<td${warn ? ' class="rx-warn"' : ''}>${esc(v)}</td>`;
    return `<details class="oxr-rc rx-box"${open ? ' open' : ''}><summary><b>Radio link and firmware</b><small class="${bad ? 'rx-warn' : 'muted'}">${bad ? `${bad} ${bad === 1 ? 'car' : 'cars'} to check` : 'All fine'}</small></summary><div class="rx-scroll"><table class="rx-link"><thead><tr><th>Car</th><th title="How often the controller had to find its car again. After an off-track it always does: that is not counted.">Link lost</th><th title="How often the chip in the car started again. After an off-track it always does: that is not counted.">Car lost power</th><th>Controller firmware</th><th>Car firmware</th><th>What to do</th></tr></thead><tbody>${l
      .map(r => {
        const w = who.find(x => x.i === r.i)!;
        return `<tr><td>${w.mark}${esc(w.name)}</td>${td(r.lost, r.lost > 0)}${td(r.power, r.power > 0)}${td(r.ctl || '–', r.oddCtl)}${td(r.car || '–', r.oddCar)}<td>${r.todo.length ? esc(r.todo.join('. ')) : '<span class="rx-ok">✓ Fine</span>'}</td></tr>`;
      })
      .join('')}</tbody></table></div></details>`;
  }
  /** the line of the race check on Home when not everybody has the same firmware ('' when they have, or nothing is known yet) */
  function firmwareNote(rows: { id: number; ctl: string; car: string }[]) {
    const part = (what: string, key: 'ctl' | 'car') => {
      const most = usual(rows.map(r => r[key])),
        odd = rows.filter(r => r[key] && r[key] !== most);
      return odd.length ? `${what} ${odd.map(r => `${r.id} (${r[key]})`).join(', ')}, the others have ${most}` : '';
    };
    const l = [part('controller', 'ctl'), part('the car of controller', 'car')].filter(Boolean);
    return l.length
      ? `Not everybody has the same firmware: ${l.join('; ')}. Give all the same with the Slot.it software before the race.`
      : '';
  }

  // ---- the sound of a lap that does not count (an empty tank): two short low tones, made here, so every audio set and none has it ----
  let ctx: AudioContext | null = null,
    ctxSink = '';
  function voidSound(volume = 1, sinkId = '') {
    try {
      const AC = root.AudioContext;
      if (!AC || !(volume > 0)) return;
      ctx = ctx || (new AC() as AudioContext);
      if (ctx.state === 'suspended') void ctx.resume();
      // (the speaker of the audio set, as its sounds; one that is gone: the computer's own)
      const c = ctx as AudioContext & { setSinkId?: (id: string) => Promise<void> };
      if (sinkId !== ctxSink && c.setSinkId) {
        ctxSink = sinkId;
        c.setSinkId(sinkId).catch(() => {});
      }
      const t = ctx.currentTime + 0.01;
      [0, 0.17].forEach((d, k) => {
        const o = ctx!.createOscillator(),
          g = ctx!.createGain();
        o.type = 'square';
        o.frequency.value = k ? 196 : 262;
        g.gain.setValueAtTime(0, t + d);
        g.gain.linearRampToValueAtTime(0.12 * Math.min(1, volume), t + d + 0.01);
        g.gain.setValueAtTime(0.12 * Math.min(1, volume), t + d + 0.11);
        g.gain.linearRampToValueAtTime(0, t + d + 0.14);
        o.connect(g).connect(ctx!.destination);
        o.start(t + d);
        o.stop(t + d + 0.15);
      });
    } catch {
      /* a sound problem never stops the race */
    }
  }
  const api = { KINDS, HEAD, changesOf, wanted, of, cellHtml, tickHtml, missingHtml, judge, linkHtml, firmwareNote, voidSound };
  root.RaceExtras = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RaceExtras: typeof RaceExtrasLib;
