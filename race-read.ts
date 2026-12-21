'use strict';
import type { Database } from './db.ts';
const D = require('./dashboard-read'),
  R = require('./reference-read'),
  E = require('./renderer/endurance');
function options(o: any): SF.RaceInputRequest {
  // any: untrusted IPC payload (checked here)
  if (
    !o ||
    typeof o.trackId !== 'string' ||
    !o.setup ||
    typeof o.setup !== 'object' ||
    !Array.isArray(o.rows) ||
    o.rows.length > 4096 ||
    o.rows.some(
      (r: Record<string, unknown> | null) => !r || ['driverId', 'carId', 'teamId'].some(k => r[k] !== undefined && typeof r[k] !== 'string')
    ) ||
    typeof o.championship !== 'boolean' ||
    (o.revision !== undefined && typeof o.revision !== 'string')
  )
    throw Error('Invalid race input request.');
  return o;
}
/** what Home made the race from: a change in one of these since then, and the race is not started on what was read before */
const MADE_FROM = [
  'drivers',
  'slotcars',
  'tracks',
  'teams',
  'racesetups',
  'championships',
  'multiclasssystems',
  'raceclasses',
  'virtualrivalsystems'
];
function read(source: any, value: unknown) {
  // any: a store of the records (jsonSource below, or the SQLite one; its rows are read by field)
  const o = options(value);
  // (a setting saved since Home read its lists, such as the draw of the heats or the row just chosen, changes nothing the race was made from)
  if (o.revision !== undefined && o.revision !== source.revision() && !source.unchangedSince?.(MADE_FROM, o.revision))
    throw require('./catalogue-read').stale();
  const setup = E.effective(o.setup),
    one = (entity: string, id?: unknown) => (typeof id === 'string' && id ? source.get(entity, id) : null),
    selected = (entity: string, ids: unknown[]) => [...new Set<unknown>(ids)].map(id => one(entity, id)).filter(Boolean);
  const teams = source.meta('teams'),
    rosters = new Set<unknown>(o.rows.flatMap(r => teams.find((t: SF.Team) => t.id === r.teamId)?.drivers || [])),
    drivers = new Set<unknown>([...rosters, ...o.rows.map(r => r.driverId)]);
  const allDrivers = source
    .meta('drivers')
    .map((d: SF.Driver) => (setup.sessionType === 'tokens' || drivers.has(d.id) ? one('drivers', d.id) : d));
  const collections: Record<string, unknown> = {
    drivers: allDrivers,
    slotcars: selected(
      'slotcars',
      o.rows.map(r => r.carId)
    ),
    teams,
    layouts: selected('layouts', [setup.layout, setup.layout2]),
    audiosets: selected('audiosets', [setup.audioSet])
  };
  for (const [entity, key] of Object.entries({
    penaltysystems: 'penaltySystem',
    fuelrules: 'fuelRules',
    weathersystems: 'weather',
    damagesystems: 'damageSystem',
    tyrewearsystems: 'tyreWear',
    safetycarsystems: 'safetyCar',
    pushsavesystems: 'pushSave',
    bopsystems: 'bopSystem',
    tokensystems: 'tokenSystem'
  }))
    collections[entity] = selected(entity, [setup[key]]);
  const display = require('./display-read').read(source, collections.layouts);
  const teamIds = new Set<unknown>([...o.rows.map(r => r.teamId), ...display.teamIds]);
  collections.teams = teams.map((t: SF.Team) => (teamIds.has(t.id) ? one('teams', t.id) : t));
  for (const entity of ['rowdesigns', 'chartdesigns', 'imagesets']) collections[entity] = display[entity];
  // (2026-12) the logos of the car makes of the cars in the race (renderer/carmakers.ts): only those, a logo is a picture
  collections.carmakers =
    typeof source.ids === 'function'
      ? makers(collections.slotcars as SF.Slotcar[], (keep: (name: unknown) => boolean) =>
          source
            .ids('carmakers')
            .map((id: string) => one('carmakers', id))
            .filter((m: SF.CarMaker | null) => m && keep(m.name))
        )
      : [];
  collections.laps = []; // Championship history has its own aggregate reader.
  return { collections, chartIds: display.chartIds, records: D.records(source.laps(o.trackId), o.trackId, setup.sessionType === 'tokens') };
}
// the car makes with a logo that the given cars have (Car make = the manufacturer field; capitals and spaces do not count)
const makeKey = (v: unknown) =>
  String(v ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
function makers(cars: SF.Slotcar[], read: (keep: (name: unknown) => boolean) => SF.CarMaker[]) {
  const makes = new Set<string>((cars || []).map(c => makeKey(c && c.manufacturer)).filter(Boolean));
  return makes.size ? read((name: unknown) => makes.has(makeKey(name))).filter(m => m && typeof m.logo === 'string' && m.logo) : [];
}
function jsonSource(db: Database) {
  return {
    ...D.jsonSource(db),
    revision: () => require('./catalogue-read').jsonRevision(db),
    get: (e: string, id: string) => db.getRecord(e, id),
    ids: (e: string) => db.list(e).map((r: SF.RecordBase) => r.id),
    meta: (e: string) =>
      db.list(e).map((r: SF.RecordBase) => R.project(e, r.id, (p: string[]) => p.reduce((x: any, k: string) => x?.[k], r))) // any: dynamic key (a part of the record, dug into along a path)
  };
}
module.exports = { options, read, jsonSource, makers, makeKey, MADE_FROM };
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
