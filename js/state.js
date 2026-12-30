// Shared app state and lookups.
import * as db from './db.js';
import { buildPlan, buildEvent, findSource, localToday, addDays } from './plan.js';

export const P = () => db.get('program');
export const today = () => new URLSearchParams(location.search).get('today') || localToday();
export const gates = () => Object.fromEntries(db.entries('gate:').map(([k, v]) => [+k.slice(5), v]));
export const plan = () => buildPlan(P(), gates());

export const logKey = (date, kind) => `log:${date}:${kind}`;
export const getLog = (date, kind) => db.get(logKey(date, kind));
export const allLogs = () => db.entries('log:').map(([, v]) => v);
export const isFinished = l => !!l?.status;

export function lightEvent(date) {
  const ls = P().fallback_plan.light_session;
  return { kind: 'light', id: 'light', date, adjust: 0, session: ls };
}
// The event to show for date+kind: a saved log keeps the content it was recorded against.
export function eventFor(date, kind) {
  const log = getLog(date, kind);
  if (kind === 'light') return lightEvent(date);
  const planned = plan().events.find(e => e.date === date && e.kind === kind);
  if (log && (!planned || planned.id !== log.sourceId || planned.adjust !== log.adjust)) {
    const src = findSource(P(), log.sourceId);
    if (src) return buildEvent(P(), kind, src, date, log.adjust);
  }
  return planned || null;
}
export function ensureLog(ev) {
  return structuredClone(getLog(ev.date, ev.kind)) ||
    { date: ev.date, kind: ev.kind, sourceId: ev.id, adjust: ev.adjust, status: null, items: {}, notes: '' };
}
export const saveLog = log => db.put(logKey(log.date, log.kind), { ...log, updatedAt: new Date().toISOString() });

export const weekOf = date => P().weeks.find(w => date >= w.date_from && date <= w.date_to)?.week ?? null;
export const mondayOf = date => addDays(date, -((new Date(date + 'T00:00:00Z').getUTCDay() + 6) % 7));
export { db };
