// The checks before a race (2.4.0, SlotForgeRestyle.md "Status Lights"): what the three lights of the main menu say and what their drop-down shows.
// Three subjects, each a light: Timing (the timing hardware), Next race (the race setup on Home: what must be fixed before Start, what is good to know,
// what is ready) and Sharing (the network, the shared library, the backup). Red: must be put right (for the race: Start stays off); amber: good to
// know; green: ready; grey: off. Pure: Home gives it what it knows (landing.js), the main menu draws it (mainbar.js).
const RaceCheckLib = (function (root: any) {
  // any: the page's global object (window, or globalThis in Node): RaceCheck is set on it
  const esc = (s: string | null | undefined) =>
    String(s ?? '').replace(
      /[&<>"']/g,
      c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c]
    );
  const RANK = { bad: 3, warn: 2, ok: 1, off: 0 };
  const worst = (items: { level: string }[]) =>
    items.reduce(
      (w: string, x: { level: string }) => ((RANK as Record<string, number>)[x.level] > (RANK as Record<string, number>)[w] ? x.level : w),
      'off'
    ); // (only things that are off: grey)
  const plural = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;

  // what to do about a problem of the race, from its words: the button and where it goes (Home has the row, the plan, the setup)
  function fixOf(text: string | null | undefined) {
    const t = String(text || '');
    if (/no track|number of lanes|length of the lanes|lane lengths/i.test(t)) return { go: 'setup', label: 'Open the race setup' };
    if (/heat plan|every heat|each heat/i.test(t)) return { go: 'home', label: 'Adjust the plan' };
    if (/\bcar\b|cars?\b.*(used|choose)|slotcar|paddock car/i.test(t)) return { go: 'home', label: 'Choose a car' };
    if (/team/i.test(t)) return { go: 'home', label: 'Choose the teams' };
    if (/driver|rival/i.test(t)) return { go: 'home', label: 'Choose the drivers' };
    if (/class/i.test(t)) return { go: 'home', label: 'Choose the classes' };
    return { go: 'home', label: 'Show on Home' };
  }

  // o = { hasSetup, setupName, issues: [text], raceOn, entries (filled rows), lanes, trackName, systems: [names], layoutName, audioName, chips: HomeStats.chips }
  function build(o: SF.RaceCheckInput = {}) {
    const chips = o.chips || [],
      chip = (k: string) => chips.find((c: SF.RaceCheckChip) => c.key === k);
    // ---- the next race ----
    const race = [];
    if (o.raceOn)
      race.push({
        level: 'ok',
        title: 'A race is on',
        sub: 'Finish it on the Race tab before the next one',
        fix: { go: 'race', label: 'Open the race' }
      });
    else if (o.stale && o.hasSetup)
      race.push({
        level: 'warn',
        title: 'Open Home to check the next race again',
        sub: 'Drivers, cars or setups may have changed since',
        fix: { go: 'home', label: 'Open Home' }
      });
    if (o.raceOn) {
      /* (said above) */
    } else if (!o.hasSetup)
      race.push({ level: 'warn', title: 'No race setup chosen', sub: 'Pick one on Home', fix: { go: 'home', label: 'Choose one' } });
    else {
      const issues = (o.issues || []).filter(Boolean);
      issues.forEach((t: string) => race.push({ level: 'bad', title: String(t), fix: fixOf(t) }));
      const rowsBad = issues.some((t: string) => /driver|car|team|rival|class/i.test(t));
      if (!rowsBad && o.entries)
        race.push({
          level: 'ok',
          // (audit 2026-11) said for the kind of race: a heat race has participants (or teams), not lanes; Solo is one driver and one car
          title:
            o.kind === 'solo'
              ? 'Driver and car ready'
              : o.kind === 'teams'
                ? `${plural(o.entries, 'team', 'teams')} with a car`
                : o.kind === 'seats'
                  ? `${plural(o.entries, 'participant', 'participants')}, a car in every car slot`
                  : o.kind === 'heats'
                    ? `${plural(o.entries, 'participant', 'participants')} with a car`
                    : `Drivers and cars on ${o.entries === o.lanes ? 'all ' : ''}${plural(o.entries, 'lane', 'lanes')}`,
          sub: o.names || ''
        });
      if (o.trackName && !issues.some((t: string) => /track|lanes/i.test(t)))
        race.push({ level: 'ok', title: `${o.trackName} · ${plural(o.lanes || 0, 'lane', 'lanes')}` });
      race.push(
        o.systems && o.systems.length
          ? { level: 'ok', title: 'Race systems ready', sub: o.systems.join(' · ') }
          : { level: 'ok', title: 'No race systems', sub: 'Laps and time only' }
      );
      if (o.layoutName) race.push({ level: 'ok', title: 'Race screen', sub: o.layoutName });
      // (2.5.2) a layout, audio set or system the setup names that was deleted
      (o.missing || []).forEach((m: string) =>
        race.push({ level: 'warn', title: 'About the race setup', sub: m, fix: { go: 'setup', label: 'Open the setup' } })
      );
      // what the timing hardware does not do for this setup, and what Grid does instead (DeviceWords.raceNotes)
      (o.device || []).forEach((m: string) =>
        race.push({ level: 'warn', title: 'On this timing hardware', sub: m, fix: { go: 'hardware', label: 'Timing Hardware' } })
      );
      if (o.firmware)
        race.push({ level: 'warn', title: 'Different firmware', sub: o.firmware, fix: { go: 'hardware', label: 'Timing Hardware' } });
      // what a setting of the track does in this race (DeviceWords.trackNotes)
      (o.trackNotes || []).forEach(m => race.push({ level: 'warn', ...m, fix: { go: 'tracks', label: 'Open Tracks' } }));
      if (!(o.missing || []).some((m: string) => /audio set was deleted/.test(m)))
        // (review: said once)
        race.push(
          o.audioName
            ? { level: 'ok', title: 'Audio set', sub: o.audioName }
            : {
                level: 'warn',
                title: 'No audio set',
                sub: 'Nothing is announced during the race',
                fix: { go: 'setup', label: 'Choose one' }
              }
        );
    }
    // (what must be fixed first, then what is good to know, then what is ready)
    race.sort((a, b) => (RANK as Record<string, number>)[b.level] - (RANK as Record<string, number>)[a.level]);
    // ---- the timing hardware ----
    const tm = chip('tm'),
      timing = [];
    if (tm) {
      const lvl = tm.state === 'on' || tm.state === 'ok' ? 'ok' : tm.state === 'warn' || tm.state === 'bad' ? 'bad' : 'bad';
      timing.push({
        level: lvl,
        title: tm.text,
        sub:
          lvl === 'ok'
            ? ''
            : /none|no timing/i.test(tm.text)
              ? 'Laps are only counted by hand (the number keys) or simulated'
              : 'Laps are not counted until it is connected',
        fix: lvl === 'ok' ? undefined : { go: 'hardware', label: /none|no timing/i.test(tm.text) ? 'Choose hardware' : 'Connect it' }
      });
    }
    const unused = chip('unused');
    if (unused)
      timing.push({
        level: 'warn',
        title: unused.text,
        sub: 'Only the timing hardware in use counts race laps',
        fix: { go: 'hardware', label: 'Choose it' }
      });
    // ---- sharing ----
    const sharing = [],
      net = chip('net'),
      lib = chip('library'),
      bk = chip('backup');
    if (net)
      sharing.push({
        level: net.state === 'on' ? 'ok' : net.state === 'warn' ? 'warn' : 'off',
        title: net.text,
        sub: o.netAddress || '',
        fix: net.state === 'on' ? { go: 'qr', label: 'Show QR code' } : { go: 'connections', label: 'Connections' }
      });
    if (lib)
      sharing.push({
        level: 'warn',
        title: lib.text,
        sub: 'They are sent when the library can be reached',
        fix: { go: 'connections', label: 'See why' }
      });
    if (bk) sharing.push({ level: 'warn', title: bk.text, sub: 'Make a backup now, or see why', fix: { go: 'backup', label: 'Backups' } });
    const count = chip('count');
    const sections: SF.RaceCheckSection[] = [
      { key: 'race', title: o.raceOn ? 'This race' : o.setupName ? 'Next race · ' + o.setupName : 'Next race', items: race },
      { key: 'timing', title: 'Timing', items: timing },
      { key: 'sharing', title: 'Sharing', items: sharing }
    ].map(s => ({ ...s, level: worst(s.items) }));
    const bad = race.filter(x => x.level === 'bad').length,
      warn = race.filter(x => x.level === 'warn').length;
    sections[0].note = o.raceOn
      ? 'On the Race tab'
      : bad
        ? `Not ready: ${bad} to fix`
        : warn
          ? `Ready to start · ${warn} to know`
          : o.hasSetup
            ? 'Ready to start'
            : '';
    sections[1].note = timing[0] && timing[0].level === 'ok' ? 'Counting laps' : timing.length ? 'Not counting laps' : '';
    sections[2].note = lib
      ? lib.text.replace(/ waiting (for the shared library|in Paddock)$/, ' to send')
      : sections[2].level === 'ok'
        ? 'Shared'
        : '';
    // (sharing that is off is grey, not red: it is a choice)
    return {
      sections,
      lights: { timing: sections[1].level, race: sections[0].level, sharing: sections[2].level },
      ready: !bad,
      bad,
      warn,
      foot: count ? count.text : ''
    };
  }

  const COLOR = { bad: '#e5484d', warn: '#f2b705', ok: '#3ecf8e', off: '#5b6270' };
  const NAMES = { timing: 'Timing', race: 'Next race', sharing: 'Sharing' };
  // the button of the main menu: three lights in the order Timing, Next race, Sharing
  function lightsHtml(c: { lights: Record<string, string> }, open: boolean) {
    const say = (k: string) =>
      `${(NAMES as Record<string, string>)[k]}: ${({ bad: 'needs you', warn: 'good to know', ok: 'ready', off: 'off' } as Record<string, string>)[c.lights[k]]}`;
    return `<button type="button" class="mb-st" id="mb-st" aria-haspopup="dialog" aria-expanded="${open ? 'true' : 'false'}" title="${esc(['timing', 'race', 'sharing'].map(say).join(' · '))}" aria-label="Status: ${esc(['timing', 'race', 'sharing'].map(say).join(', '))}">${[
      'timing',
      'race',
      'sharing'
    ]
      .map(k => `<i class="${esc(c.lights[k])}" style="--c:${(COLOR as Record<string, string>)[c.lights[k]]}" aria-hidden="true"></i>`)
      .join('')}<b aria-hidden="true">▾</b></button>`;
  }
  const mark = { ok: '✓', bad: '!', warn: 'i', off: '–' };
  // the drop-down: a section per light, what is in it, a button to put it right; along the bottom what is in the database
  function panelHtml(c: { sections: any[]; foot?: string }, o: { live?: string } = {}) {
    // any: the sections of build(), looked up by key (the types would keep the ones that are not found)
    const order = ['race', 'timing', 'sharing'];
    return `${order
      .map(k => c.sections.find((s: SF.RaceCheckSection) => s.key === k))
      .filter(s => s && s.items.length)
      .map(
        s =>
          `<section class="mbs-sec" data-sec="${esc(s.key)}"><div class="mbs-h" style="--c:${(COLOR as Record<string, string>)[s.level]}"><i aria-hidden="true"></i><b>${esc(s.title)}</b>${s.note ? `<small>${esc(s.note)}</small>` : ''}</div><ul>${s.items
            .map(
              (x: SF.RaceCheckItem) =>
                `<li class="${esc(x.level)}"><i aria-hidden="true">${(mark as Record<string, string>)[x.level]}</i><span>${esc(x.title)}${x.sub && x.sub !== x.title ? `<small>${esc(x.sub)}</small>` : ''}</span>${x.fix ? `<button type="button" class="btn" data-st-go="${esc(x.fix.go)}">${esc(x.fix.label)}</button>` : '<span></span>'}</li>`
            )
            .join('')}</ul></section>`
      )
      .join(
        ''
      )}${c.foot || o.live ? `<div class="mbs-foot"><span>${esc(c.foot || '')}</span>${o.live ? `<span>${esc(o.live)}</span>` : ''}</div>` : ''}`;
  }

  const api = { build, fixOf, lightsHtml, panelHtml, COLOR, worst };
  root.RaceCheck = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RaceCheck: typeof RaceCheckLib;
