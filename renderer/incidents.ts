// SlotForge Grid (plan §7 race report, §8 statistics, §10 item 12): what the timing device saw happen to each car in a race, counted from the
// race log that the device bindings write (oxigenlink.ts 'oxigen-*', carrerarace.ts 'cu-*', car control 'carcontrol-limit'). It is saved with
// the car's result (standing.incidents) and shown on the race report's "Controller incidents" page and in the statistics.
// Pure functions, tested in Node.
const IncidentsLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  'use strict';
  /** what is counted, in the order the report shows it: [key, column title, a word for one, for more] */
  const KINDS: [keyof SF.CarIncidents, string, string, string][] = [
    ['deslots', 'Deslots', 'deslot', 'deslots'],
    ['resets', 'Resets', 'reset', 'resets'],
    ['linkLost', 'Link lost', 'link drop', 'link drops'],
    ['battery', 'Battery low', 'battery warning', 'battery warnings'],
    ['missed', 'Missed laps', 'missed lap', 'missed laps'],
    ['pitLane', 'Pit lane', 'pit-lane visit', 'pit-lane visits'],
    ['trackCalls', 'Track calls', 'track call', 'track calls'],
    ['limited', 'Speed limits', 'speed limit', 'speed limits'],
    ['filtered', 'Filtered', 'filtered record', 'filtered records']
  ];
  const FILTERED = new Set(['oxigen-glitch', 'oxigen-lap-ignored', 'cu-suspect', 'cu-duplicate', 'cu-out-of-order']);
  /** the car-control sources (carcontrol.ts) that are something that happened in the race: an empty tank, damage, a failure, a race rule, a
   * slow-down penalty, the Race Director's own limit, an engine used up */
  const INCIDENT_LIMITS = new Set(['fuel', 'damage', 'failure', 'rule', 'penalty', 'manual', 'engine']);
  /** the incidents of car i (its index in the race) from the race log; null when the device saw nothing worth saving */
  function of(events: Partial<SF.RaceEvent>[] | null | undefined, i: number): SF.CarIncidents | null {
    const n: SF.CarIncidents = {};
    const add = (k: keyof SF.CarIncidents, by = 1) => {
      (n as Record<string, number>)[k] = ((n as Record<string, number>)[k] || 0) + by;
    };
    for (const e of events || []) {
      if (!e || e.car !== i || typeof e.type !== 'string') continue;
      const x = e as Record<string, unknown>;
      switch (e.type) {
        case 'oxigen-off-track':
          add('deslots');
          break;
        case 'oxigen-reset':
          add('resets');
          break;
        case 'oxigen-offline':
          add('linkLost');
          break;
        case 'oxigen-battery-low':
          add('battery');
          break;
        case 'oxigen-missed':
          add('missed', Math.max(1, (Number(x.step) || 2) - 1));
          break;
        case 'oxigen-trackcall':
        case 'arc-trackcall':
          add('trackCalls');
          break;
        case 'oxigen-pit':
        case 'cu-pit':
          if (x.inPit) add('pitLane');
          break;
        case 'carcontrol-limit': {
          // (oxigenlink.ts) src: the sources below full speed, [source, %]. Only what happened in the race is an incident; what the race was
          // set up with (a driver's level, rookie protection, a class, Balance of Power, weather, tyres, fuel weight...) is not
          const src = Array.isArray(x.src) ? (x.src as [string, number][]) : null,
            hit = src ? src.filter(([s]) => INCIDENT_LIMITS.has(s)) : null;
          if (hit && !hit.length) break;
          const pct = hit ? Math.min(...hit.map(([, p]) => Number(p))) : Number(x.pct);
          if (pct >= 0 && pct < 100) {
            add('limited');
            if (n.lowest === undefined || pct < n.lowest) n.lowest = pct;
          }
          break;
        }
        default:
          if (FILTERED.has(e.type)) add('filtered');
      }
    }
    return Object.keys(n).length ? n : null;
  }
  /** a short line for a person: "2 deslots, 1 link drop, slowed to 30 %" ("" for nothing) */
  function words(n: SF.CarIncidents | null | undefined) {
    if (!n) return '';
    const out = KINDS.filter(([k]) => k !== 'limited' && Number(n[k]) > 0).map(
      ([k, , one, more]) => `${n[k]} ${Number(n[k]) === 1 ? one : more}`
    );
    if (Number(n.limited) > 0) out.push(n.lowest !== undefined ? `slowed to ${n.lowest} %` : 'slowed');
    return out.join(', ');
  }
  /** the columns a table of these rows needs: only the kinds that happened to some car */
  const columns = (rows: (SF.CarIncidents | null | undefined)[]) => KINDS.filter(([k]) => rows.some(r => r && Number(r[k]) > 0));
  /** the incidents of several races added up (a driver's or a car's statistics) */
  function sum(list: (SF.CarIncidents | null | undefined)[]): SF.CarIncidents | null {
    const n: SF.CarIncidents = {};
    for (const r of list) {
      if (!r) continue;
      for (const [k] of KINDS) if (Number(r[k]) > 0) (n as Record<string, number>)[k] = (Number(n[k]) || 0) + Number(r[k]);
      if (r.lowest !== undefined && (n.lowest === undefined || r.lowest < n.lowest)) n.lowest = r.lowest;
    }
    return Object.keys(n).length ? n : null;
  }
  const api = { KINDS, of, words, columns, sum };
  root.Incidents = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var Incidents: typeof IncidentsLib;
