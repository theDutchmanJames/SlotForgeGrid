'use strict';
// SlotForge Grid: Home for a heat race and a Qualy Shootout (docs/previews/heat-page.html, design A). You choose who races in one place ("Choose
// drivers…"); Grid makes the heats. Every name stands once: on a row of drivers when everyone races every heat, else in the heats themselves. A click on
// a name opens its car, its class and its controller. A shootout has the same groups and cars in every round: its rounds are one line, and its groups
// stand as cards when there is more than one (docs/previews/shootout-rounds.html). "Change by hand" shows every place of every heat, to swap two by a click or by dragging.
// Pure: words and HTML from what Home (landing.ts) gives it; Home has the clicks.
const HeatPageLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const esc = (s: unknown) =>
    String(s === null || s === undefined ? '' : s).replace(
      /[&<>"']/g,
      c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c]!
    );
  const Hs = (): typeof HeatsLib => root.Heats || require!('./heats.js');
  type Person = {
    name: string;
    /** a small line under the name: the car, the class, the drivers of a team */
    sub?: string;
    /** what is still missing before the race can start */
    need?: string;
  };
  type Place = { p: number; lane: number };
  type Input = {
    people: Person[];
    /** 'driver' or 'team' */
    noun: string;
    /** the heats (null: none yet); a Qualy Shootout: the groups of a round, the same in every round */
    schedule: Place[][] | null;
    /** a Qualy Shootout: the minutes of every round, and the break after each (seconds) */
    rounds?: { minutes: number[]; pause: number } | null;
    /** names of the heats (class heats) */
    labels?: string[];
    /** cars that race at once */
    lanes: number;
    /** what there is to know of the plan, one line each */
    lines?: string[];
    /** Change by hand is on; sel: the place clicked first; msg: why a swap could not be made */
    edit?: boolean;
    sel?: { heat: number; lane: number } | null;
    msg?: string;
    edited?: boolean;
    /** the name that is open, and in which heat (-1: on the row of drivers); pop: its card */
    open?: { p: number; heat: number } | null;
    pop?: (p: number, lane: number) => string;
    colour: (slot: number) => string;
    ink: (colour: string) => string;
    /** the second screen: nothing to click */
    display?: boolean;
    disabled?: boolean;
    /** Swap Seats: the drivers change cars on purpose */
    seats?: boolean;
    /** the controller of a participant in a heat (-1: usually), when some have one of their own (fixedids.ts); else it is the place */
    number?: ((p: number, heat: number) => number) | null;
  };
  /** does somebody take another controller in a heat? */
  const changes = (o: Input) =>
    !!o.number && !!o.schedule && o.schedule.some((h, k) => h.some(e => o.number!(e.p, k) !== o.number!(e.p, -1)));
  const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
  /** does everyone race in every heat? */
  const everyone = (schedule: Place[][] | null, count: number) =>
    !!schedule && !!schedule.length && schedule.every(h => h.length === count);
  /** the line beside the title */
  function sub(o: Input) {
    if (!o.people.length) return '';
    if (!o.schedule) return o.display ? '' : 'click a name for the car';
    if (o.rounds) {
      const g = o.schedule.length;
      return `${g > 1 ? `${g} groups, each drives every round` : 'everyone drives every round'} · the fastest lap counts${o.display ? '' : ' · click a name for the car or the controller'}`;
    }
    const st = Hs().stats(o.schedule, o.people.length, o.lanes),
      moves = o.number ? changes(o) : st.per.some(x => x.lanes.filter((n: number) => n > 0).length > 1);
    const heats = everyone(o.schedule, o.people.length)
      ? o.schedule.length === 1
        ? 'everyone races'
        : 'everyone races every heat'
      : st.equal
        ? `everyone races ${plural(st.maxHeats, 'heat')}`
        : `${st.minHeats} to ${plural(st.maxHeats, 'heat')} each`;
    return `${heats}${!o.seats && !moves && st.maxHeats > 1 ? ', always with the same controller' : ''}${o.display || o.edit || o.seats ? '' : ' · click a name for the car or the controller'}`;
  }
  const tone = (o: Input, slot: number) => {
    const c = o.colour(slot);
    return `--c:${esc(c)};--on:${esc(o.ink(c))}`;
  };
  /** a name with its number: a button that opens its card */
  function nameHtml(o: Input, p: number, heat: number, lane: number, usual: number) {
    const x = o.people[p]!,
      open = !!o.open && o.open.p === p && o.open.heat === heat,
      own = o.number && lane >= 0 ? o.number(p, heat) : lane + 1,
      often = o.number && usual >= 0 ? o.number(p, -1) : usual + 1,
      no = lane >= 0 ? `<span class="hp-n">${own || '?'}</span>` : '',
      other =
        !o.seats && heat >= 0 && often > 0 && often !== own
          ? `<small title="This number is taken in this heat">usually ${often}</small>`
          : x.sub && heat < 0
            ? `<small>${esc(x.sub)}</small>`
            : '',
      body = `${no}<span class="hp-t">${esc(x.name)}${other}</span>${x.need ? '<span class="hp-need" aria-hidden="true">!</span>' : ''}`;
    return `<li class="hp-who${x.need ? ' need' : ''}${open ? ' open' : ''}" style="${tone(o, Math.max(0, lane >= 0 ? lane : p))}">${
      o.display
        ? `<span class="hp-name">${body}</span>`
        : `<button type="button" class="hp-name" data-hp-open="${p}:${heat}" aria-expanded="${open}"${x.need ? ` title="${esc(x.need)}"` : ''}${o.disabled ? ' disabled' : ''}>${body}</button>`
    }${open && o.pop ? o.pop(p, lane) : ''}</li>`;
  }
  const heatHead = (o: Input, k: number, note: string) =>
    `<h4>${o.rounds ? 'Group' : 'Heat'} ${k + 1}${o.labels && o.labels[k] ? ` <span class="hp-label">${esc(o.labels[k])}</span>` : ''}<em>${esc(note)}</em></h4>`;
  /** the rounds of a shootout on one line, with the break between them */
  const roundsHtml = (r: NonNullable<Input['rounds']>) =>
    `<div class="hp-rounds">${r.minutes
      .map(
        (m, k) =>
          `${k && r.pause ? `<i>break<br>${esc(Hs().clock(r.pause))}</i>` : ''}<div${k ? '' : ' class="first"'}><b>Round ${k + 1}</b>${k ? '' : '<span>starts first</span>'}<span class="hp-min">${esc(m)} min</span></div>`
      )
      .join('')}</div>`;
  function heatsHtml(o: Input) {
    const plan = o.schedule!,
      n = o.people.length,
      own = Hs().numbersOf(plan, n);
    if (o.rounds)
      return `${roundsHtml(o.rounds)}${
        plan.length > 1
          ? `<div class="hp-heats">${plan
              .map(
                (h, k) =>
                  `<section class="hp-heat${k ? '' : ' first'}">${heatHead(o, k, k ? `after group ${k}` : 'drives first in every round')}<ol>${h.map(e => nameHtml(o, e.p, k, e.lane, e.lane)).join('')}</ol></section>`
              )
              .join('')}</div>`
          : ''
      }`;
    if (o.edit)
      return `<div class="hp-heats edit">${plan
        .map(
          (h, k) =>
            `<section class="hp-heat">${heatHead(o, k, plural(h.length, 'car'))}<ol>${Array.from({ length: o.lanes }, (_, l) => {
              const e = h.find(x => x.lane === l),
                on = !!o.sel && o.sel.heat === k && o.sel.lane === l;
              return `<li class="hp-who${e ? '' : ' empty'}" style="${tone(o, l)}"><button type="button" class="hpcell${on ? ' sel' : ''}" data-hp="${k}:${l}" aria-pressed="${on}" draggable="${!!e}" title="Click this place, then another one, to swap the two"><span class="hp-n">${e && o.number ? o.number(e.p, k) || '?' : l + 1}</span><span class="hp-t">${e ? esc(o.people[e.p]!.name) : '<span class="muted">free</span>'}</span></button></li>`;
            }).join('')}</ol></section>`
        )
        .join('')}</div>`;
    if (everyone(plan, n))
      return `<div class="hp-all">${plan.map((_, k) => `<div${k ? '' : ' class="first"'}><b>Heat ${k + 1}</b><span>${o.labels && o.labels[k] ? esc(o.labels[k]) + ' · ' : ''}all ${plural(n, o.noun)}${k ? '' : ' · starts first'}</span></div>`).join('')}</div>`;
    return `<div class="hp-heats">${plan
      .map(
        (h, k) =>
          `<section class="hp-heat${k ? '' : ' first'}">${heatHead(o, k, k ? plural(h.length, 'car') : 'starts first')}<ol>${[...h]
            .sort((a, b) => (o.number ? o.number(a.p, k) - o.number(b.p, k) : a.lane - b.lane))
            .map(e => nameHtml(o, e.p, k, e.lane, own[e.p]!))
            .join('')}</ol></section>`
      )
      .join('')}</div>`;
  }
  /** the page between the head of Start a race and its foot */
  function html(o: Input) {
    const n = o.people.length,
      off = o.disabled ? ' disabled' : '',
      all = everyone(o.schedule, n),
      own = o.schedule ? Hs().numbersOf(o.schedule, n) : [];
    const acts = o.display
      ? ''
      : `<span class="hp-acts"><button type="button" class="btn${n ? '' : ' primary'}" id="chooserows"${off}>${o.noun === 'team' ? 'Choose teams…' : 'Choose drivers…'}</button>${
          o.schedule && !o.rounds
            ? `${all ? '' : `<button type="button" class="btn" id="reshuffle"${off} title="Make another plan with the same settings">Shuffle</button>`}<button type="button" class="btn${o.edit ? ' primary' : ''}" id="heatedit" aria-pressed="${!!o.edit}"${off}>${o.edit ? 'Done' : 'Change by hand'}</button>${o.edited ? `<button type="button" class="btn" id="resetplan"${off} title="Go back to the plan that was made, without your changes">Reset my changes</button>` : ''}<button type="button" class="btn" id="heatsheet" title="Make a PDF of the heat list, to print or pin up">Print</button>`
            : ''
        }</span>`;
    const names =
      n && !o.edit && (!o.schedule || all)
        ? `<ol class="hp-row">${o.people.map((_, p) => nameHtml(o, p, -1, own[p] ?? -1, own[p] ?? -1)).join('')}</ol>`
        : '';
    return `<section class="hp" aria-label="Who races, and the heats"><div class="hp-head"><b>${plural(n, o.noun)}</b><span class="muted">${esc(sub(o))}</span>${acts}</div>${
      n ? '' : `<p class="hp-empty muted">Choose who races, and Grid makes the heats.</p>`
    }${names}${
      o.edit
        ? `<p class="hp-hint" role="status">${o.sel ? 'Now click the place to swap it with.' : 'Drag a driver to another place, or click one and then the other: the two swap.'}</p>${o.msg ? `<p class="hp-hint hpwarn" role="alert">${esc(o.msg)}</p>` : ''}`
        : ''
    }${o.schedule ? heatsHtml(o) : ''}${
      o.lines && o.lines.length && !o.display
        ? `<ul class="hp-lines">${o.lines.map(t => `<li${/do not race the same|not shared evenly/.test(t) ? ' class="hpwarn"' : ''}>${esc(t)}</li>`).join('')}</ul>`
        : ''
    }<span id="heatsheetmsg" class="muted" role="status"></span></section>`;
  }
  const api = { html, everyone, sub };
  root.HeatPage = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var HeatPage: typeof HeatPageLib;
