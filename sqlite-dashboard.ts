'use strict';
import type { WorkingStore } from './sqlite-working.ts';
const D = require('./dashboard-read'),
  Race = require('./race-read'),
  C = require('./sqlite-catalogue'),
  R = require('./sqlite-references'),
  H = require('./history-read');
function source(s: WorkingStore) {
  return {
    revision: () => C.revision(s),
    unchangedSince: (entities: string[], since: string) => C.unchangedSince(s, entities, since),
    homeSummary: (o: unknown, context: unknown) => require('./sqlite-home').summary(s, o, context),
    meta(entity: string) {
      return s
        .statement('SELECT id FROM records WHERE entity=? ORDER BY ordinal')
        .all(entity)
        .map((r: { id: string }) => R.project(s, entity, r.id));
    },
    get: (entity: string, id: string) => s.get(entity, id, true)?.value ?? null,
    ids: (entity: string) =>
      s
        .statement('SELECT id FROM records WHERE entity=? ORDER BY ordinal')
        .all(entity)
        .map((r: { id: string }) => r.id),
    *sessions() {
      for (const { id } of s.statement('SELECT id FROM history_sessions ORDER BY ordinal').iterate())
        yield C.readFields(s, 'sessions', id, D.SESSION); // (audit 2026-11: one query per session, not one per field)
    },
    *navigationSessions(o: { trackId: string; champId: string }) {
      for (const { id } of s
        .statement(
          "SELECT id FROM history_sessions WHERE (json_extract(summary,'$.sessionType')='qualifying' AND json_extract(summary,'$.trackId')=?) OR (?<>'' AND json_extract(summary,'$.champ.id')=?) ORDER BY ordinal"
        )
        .iterate(o.trackId, o.champId, o.champId))
        yield C.readFields(s, 'sessions', id, D.SESSION); // (audit 2026-11: one query per session, not one per field)
    },
    navigationSession: (id: string) => {
      const row = s.get('sessions', id, false)?.value;
      return row ? H.sessionValue(row) : null;
    },
    *laps(trackId?: string | null) {
      const rows =
        trackId === undefined
          ? s
              .statement(
                "SELECT f.json FROM records r JOIN fields f ON f.entity='laps' AND f.id=r.id AND f.path='[]' WHERE r.entity='laps' ORDER BY r.ordinal"
              )
              .iterate()
          : s
              .statement(
                "SELECT f.json FROM history_laps h JOIN fields f ON f.entity='laps' AND f.id=h.id AND f.path='[]' WHERE h.trackId=? ORDER BY h.ordinal"
              )
              .iterate(trackId);
      for (const row of rows) yield JSON.parse(row.json);
    }
  };
}
const home = (s: WorkingStore, o: unknown) => s.transaction(() => D.home(source(s), o));
const navigation = (s: WorkingStore, o: unknown) => s.transaction(() => D.navigation(source(s), o));
const race = (s: WorkingStore, o: unknown) => s.transaction(() => Race.read(source(s), o));
const charts = (s: WorkingStore, ids: string[]) => s.transaction(() => require('./display-read').charts(source(s), ids));
const season = (s: WorkingStore, o: unknown) =>
  s.transaction(() => {
    const H = require('./sqlite-history');
    return require('./season-read').read(
      {
        championship: (id: string) => s.get('championships', id, false)?.value,
        *sessions(id: string) {
          for (const row of s
            .statement("SELECT id FROM history_sessions WHERE json_extract(summary,'$.champ.id')=? ORDER BY ordinal")
            .iterate(id))
            yield H.sessionValue(s, row.id);
        },
        *laps(id: string, p: { asTeam?: boolean; driverId?: string; teamId?: string }) {
          for (const row of s
            .statement(
              "SELECT f.json FROM lap_index l CROSS JOIN records r ON r.entity='laps' AND r.id=l.id JOIN fields f ON f.entity='laps' AND f.id=l.id AND f.path='[]' WHERE l.sessionId=? AND (?=1 OR l.driverId=?) ORDER BY r.ordinal"
            )
            .iterate(id, p.asTeam ? 1 : 0, p.driverId || '')) {
            const lap = JSON.parse(row.json);
            if (p.asTeam ? lap.teamId === p.teamId : lap.driverId === p.driverId) yield lap;
          }
        },
        track: (id: string) => H.selected(s, 'tracks', id, require('./history-read').TRACK)
      },
      o
    );
  });
module.exports = { home, navigation, race, season, charts, source };
export type {}; // (TypeScript: a module of its own, so its top-level names stay its own; docs/typescript-plan.md, phase 3)
