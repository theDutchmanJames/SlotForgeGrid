// SlotForge Grid: one event of practice, qualifying and the race, made as one race setup ("Practice before the race" and "Qualifying before the
// race", in minutes). Home keeps the same drivers, cars and controllers for all parts and shows which part is next; the qualifying sets the
// starting grid; the results of the race show the parts before it. Not for heats (a championship round holds those sessions) and not for the
// other kinds of session. Pure: the parts, what is raced in each, what is kept of a finished part, and the HTML.
const RaceEventLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const LABEL: Record<SF.EventPartKey, string> = { practice: 'Practice', qualifying: 'Qualifying', race: 'Race' };
  const ORDER: SF.EventPartKey[] = ['practice', 'qualifying', 'race'];
  const esc = (s: unknown) =>
    String(s ?? '').replace(
      /[&<>"']/g,
      c => (({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }) as Record<string, string>)[c]
    );
  const minutes = (v: unknown) => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? n : 0;
  };
  const minText = (n: number) => `${n} ${n === 1 ? 'minute' : 'minutes'}`;
  const s3 = (ms: unknown) => (Number(ms) > 0 ? (Number(ms) / 1000).toFixed(3) : '–');

  /** the parts of the event a race setup (as saved) is, in order; none when it is a race on its own */
  function partsOf(setup: any): SF.EventPart[] {
    // any: a race setup as saved, its fields read by name
    if (!setup || !(setup.sessionType === 'race' || (setup.sessionType === 'endurance' && setup.enduranceBy !== 'heats'))) return [];
    const p = minutes(setup.evPractice),
      q = minutes(setup.evQualifying);
    if (!p && !q) return [];
    return [
      ...(p ? [{ part: 'practice' as const, label: LABEL.practice, minutes: p }] : []),
      ...(q ? [{ part: 'qualifying' as const, label: LABEL.qualifying, minutes: q }] : []),
      { part: 'race' as const, label: LABEL.race, minutes: 0 }
    ];
  }

  /** where the event of this setup is: tag is its entry in the setting eventTags. null: not an event */
  function stateOf(tag: SF.EventTag | null | undefined, setup: any): SF.EventState | null {
    // any: a race setup as saved
    const parts = partsOf(setup);
    if (!parts.length) return null;
    const mine = tag && tag.setupId === setup.id ? tag : null,
      before = (mine && Array.isArray(mine.before) ? mine.before : []).filter(b => b && parts.some(p => p.part === b.part)),
      now = (mine && parts.find(p => p.part === mine.part)) || parts[0];
    return { id: mine ? mine.id : '', parts, now, before, started: !!mine };
  }

  /** the race setup that is raced in a part: the race itself, or a practice or qualifying of that many minutes with the same rules. The teams of an
   * endurance race can swap drivers then too, whenever they like and without a penalty (the Race Director presses Swap done) */
  function setupFor(setup: any, p: SF.EventPart): any {
    // any: a race setup as saved, given back as one
    if (p.part === 'race') return setup;
    return {
      ...setup,
      sessionType: p.part,
      duration: p.minutes,
      tyreChanges: 0,
      resourceSystem: '', // (the allowance of tyres, repairs and pushes is for the race)
      ...(p.part === 'practice' ? { practiceBy: 'time' } : {}),
      ...(setup.sessionType === 'endurance'
        ? {
            endurance: {
              on: true,
              unit: 'minutes',
              mode: 'free',
              every: 30,
              moments: [],
              stintMin: 0,
              stintMax: 0,
              totalMin: 0,
              totalMax: 0,
              warn: 0,
              confirm: 'button',
              seconds: 0,
              next: setup.swapNext === 'chosen' ? 'chosen' : 'order',
              grace: 0,
              penalty: 0,
              repeat: 0,
              late: 'count',
              early: 'allow',
              minPenalty: 0
            }
          }
        : {})
    };
  }

  /** what is kept of a finished part: its session and the result in short, for the starting grid and the results of the race */
  function kept(part: SF.EventPartKey, sessionId: string, standings: SF.Standing[] | null | undefined): SF.EventDone {
    return {
      part,
      sessionId,
      rows: (standings || [])
        .filter(x => x && !x.virtual)
        .map(x => ({
          name: String((x.asTeam ? x.teamName : '') || x.driverName || ''),
          driverId: x.driverId || '',
          ...(x.asTeam && x.teamId ? { teamId: x.teamId } : {}),
          laps: Number(x.laps) || 0,
          best: Number(x.best) > 0 ? Number(x.best) : null
        }))
    };
  }

  /** the entry of eventTags after a part was saved: the next part, with what is kept of this one; null after the race (the event is over) */
  function after(ev: SF.EventRun, done: SF.EventDone): SF.EventTag | null {
    const i = ev.parts.findIndex(p => p.part === ev.part);
    if (ev.part === 'race' || i < 0 || !ev.parts[i + 1]) return null;
    return { id: ev.id, setupId: ev.setupId, part: ev.parts[i + 1].part, before: [...ev.before.filter(b => b.part !== done.part), done] };
  }

  /** the entry of eventTags when the Race Director chooses another part */
  const choose = (st: SF.EventState, setupId: string, part: string, newId: () => string): SF.EventTag => ({
    id: st.id || newId(),
    setupId,
    part: (st.parts.find(p => p.part === part) || st.now).part,
    before: st.before
  });

  /** the setting eventTags with the entry of one race setup put in, or taken out (null): the events of other setups stay */
  const withTag = (
    tags: Record<string, SF.EventTag> | null | undefined,
    setupId: string,
    tag: SF.EventTag | null
  ): Record<string, SF.EventTag> => ({
    ...Object.fromEntries(Object.entries(tags || {}).filter(([k]) => k !== setupId)),
    ...(tag ? { [setupId]: tag } : {})
  });

  /** the finished parts as their saved sessions are now: a result that was corrected counts as corrected, a session that was deleted is gone. read gives
   * the session, or null when there is none; when it cannot be read, what was kept stays */
  const refresh = async (
    st: SF.EventState,
    read: (id: string) => Promise<{ standings?: SF.Standing[] } | null>
  ): Promise<SF.EventState> => ({
    ...st,
    before: (
      await Promise.all(
        st.before.map(async b => {
          try {
            const s = await read(b.sessionId);
            return s ? kept(b.part, b.sessionId, s.standings) : null;
          } catch {
            return b;
          }
        })
      )
    ).filter((b): b is SF.EventDone => !!b)
  });

  /** the order of the qualifying of this event as the starting grid reads it: the team in place of the driver for a race of teams */
  const gridOf = (st: { before: SF.EventDone[] } | null) => {
    const q = st && st.before.find(b => b.part === 'qualifying');
    return q ? q.rows.map(r => ({ driverId: r.teamId || r.driverId, driverName: r.name, best: r.best })) : null;
  };

  /** the strip of Home: a button for every part, the one that is next marked. raceText: how long the race is; display: the second screen */
  function stripHtml(st: SF.EventState, raceText: string, display = false): string {
    const nowAt = st.parts.indexOf(st.now);
    const items = st.parts
      .map((p, i) => {
        const done = st.before.some(b => b.part === p.part),
          now = p === st.now,
          said = now ? 'Next' : done ? 'Done' : i < nowAt ? 'Skipped' : '',
          text = p.part === 'race' ? raceText : minText(p.minutes);
        const inner = `<b>${done && !now ? '<span aria-hidden="true">✓ </span>' : ''}${p.label}</b><small>${esc(text)}</small>${said ? `<i>${said}</i>` : ''}`;
        const cls = `ev-part${now ? ' now' : ''}${done ? ' done' : ''}`;
        return `<li>${display ? `<span class="${cls}">${inner}</span>` : `<button type="button" class="${cls}" data-evpart="${p.part}"${now ? ' aria-current="step"' : ''} title="${now ? 'Start runs this part' : done ? `Run the ${p.label.toLowerCase()} again` : `Go to the ${p.label.toLowerCase()}`}">${inner}</button>`}</li>`;
      })
      .join('');
    return `<section class="ev" id="hm-event" aria-label="This event"><ol>${items}</ol>${
      st.started && !display ? '<button type="button" class="btn ev-reset" id="evreset">Start over</button>' : ''
    }</section>`;
  }

  /** the parts before the race, on the page of its results (open: a button to open that session) and in the PDF */
  function resultsHtml(ev: SF.SessionEvent | null | undefined, open = false): string {
    const before =
      ev && Array.isArray(ev.before) ? ev.before.filter(b => b && LABEL[b.part] && Array.isArray(b.rows) && b.rows.length) : [];
    if (!before.length) return '';
    return `<div class="evr">${before
      .slice()
      .sort((a, b) => ORDER.indexOf(a.part) - ORDER.indexOf(b.part))
      .map(
        b =>
          `<section class="evr-part"><div class="evr-h"><h3>${LABEL[b.part]}</h3>${open && b.sessionId ? `<button type="button" class="btn" data-evopen="${esc(b.sessionId)}">Open ${LABEL[b.part].toLowerCase()}</button>` : ''}</div>
      <table class="fields evr-t"><thead><tr><th>Pos</th><th>Driver</th><th>Best lap</th><th>Laps</th></tr></thead><tbody>${b.rows
        .map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.name)}</td><td>${s3(r.best)}</td><td>${esc(r.laps)}</td></tr>`)
        .join('')}</tbody></table></section>`
      )
      .join('')}</div>`;
  }

  const PRINT = `
      .evr { display: grid; grid-template-columns: repeat(auto-fit, minmax(70mm, 1fr)); gap: 8pt; margin: 8pt 0; } .evr-part { break-inside: avoid; } .evr h3 { margin: 0 0 3pt; font-size: 10pt; }
      .evr-t { width: 100%; border-collapse: collapse; font-size: 8.5pt; font-variant-numeric: tabular-nums; } .evr-t th, .evr-t td { padding: 2pt 4pt; border-bottom: .6pt solid var(--line, #ccc); text-align: left; } .evr-t th { color: var(--mut, #666); font-size: 7.4pt; }`;

  /** the parts before the race in words, for the summary of a race setup ('' when there are none) */
  function words(setup: any): string {
    // any: a race setup, or the values of its form
    const b = partsOf(setup).filter(p => p.part !== 'race');
    return b.map(p => `${p.label.toLowerCase()} of ${minText(p.minutes)}`).join(', then ');
  }

  const api = {
    LABEL,
    partsOf,
    stateOf,
    setupFor,
    kept,
    after,
    choose,
    withTag,
    refresh,
    gridOf,
    stripHtml,
    resultsHtml,
    PRINT,
    words,
    minText
  };
  root.RaceEvent = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var RaceEvent: typeof RaceEventLib;
