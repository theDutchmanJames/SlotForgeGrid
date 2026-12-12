// SlotForge Digital (phase 7): the ghost car and the pace car as every screen sees them. The ghost runs in virtualrival.ts, the Carrera pace car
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
    ghost?: { settings?: SF.GhostSettings; pace?: () => number } | null;
    rivals?: SF.VirtualRivalCar[];
    status?: string;
    flag?: string;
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

  const api = { WORDS, STATE_WORDS, settings, stateOf, laps, paceCar };
  root.GhostView = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var GhostView: typeof GhostViewLib;
