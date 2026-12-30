// Pure plan logic: no DOM, no storage. All program content comes from the imported JSON.
export const addDays = (iso, n) => {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
export const localToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const RAMADAN_TIME = '20:30';
export const AFTER_RAMADAN_TIME = '18:00'; // a Ramadan week repeated after Ramadan

// Which source week fills each calendar slot. Dates of Ramadan, Eid and the race never move:
// a failed week 3/5 gate puts that week again in the NEXT slot; a failed week 9 gate puts week 9 in slot 11.
export function weekSources(program, gates) {
  const src = {};
  for (const w of program.weeks) src[w.week] = w.week;
  for (const w of program.weeks) {
    const n = w.week;
    const phase = program.phases.find(p => p.gate.check_in_week === src[n]);
    if (!phase) continue;
    const rec = gates[n];
    if (!rec || !rec.submitted || rec.ticks.every(Boolean)) continue;
    const rw = phase.gate.repeat_week;
    if ((rw === 3 || rw === 5) && n + 1 !== 10 && n + 1 < 13) src[n + 1] = rw;
    else if (rw === 9 && n === 9) src[11] = 9;
  }
  return src;
}

export const effortText = t => !t ? '—' : t.min === t.max ? `${t.min}` : `${t.min}–${t.max}`;

const shiftTarget = (t, by) => t && { min: Math.max(1, t.min + by), max: Math.max(1, t.max + by) };
// The data's Ramadan weeks lower only the main sets and the catch-up drill; the back-kick recovery,
// warm-ups, other drills, cool-downs, core and strength are the same all year.
const ramadanLowers = (item, exerciseId) =>
  (item.part === 'main' || exerciseId === 'catchup') && exerciseId !== 'back_kick_board';

// by = -1: a normal week done in Ramadan (all targets one lower).
// by = +1: a Ramadan week done after Ramadan (undo the reduction built into the data).
export function adjustItem(item, by) {
  const applies = id => by < 0 || ramadanLowers(item, id);
  const it = structuredClone(item);
  if (it.segments) {
    for (const s of it.segments) if (applies(s.exercise_id)) s.effort_target = shiftTarget(s.effort_target, by);
    const t = it.segments.map(s => s.effort_target);
    it.effort_target = { min: Math.min(...t.map(x => x.min)), max: Math.max(...t.map(x => x.max)) };
    it.display_ar.effort = it.segments.map(s => `${s.short_ar} ${effortText(s.effort_target)}`).join('، ');
  } else if (applies(it.exercise_id)) {
    it.effort_target = shiftTarget(it.effort_target, by);
    it.display_ar.effort = effortText(it.effort_target);
  }
  return it;
}

export function findSource(program, id) {
  if (id === program.race_day.id) return program.race_day;
  for (const w of program.weeks)
    for (const list of [w.sessions, w.core_sessions, w.strength_sessions]) {
      const s = list.find(x => x.id === id);
      if (s) return s;
    }
  return null;
}

export function buildEvent(program, kind, source, date, adjust = 0) {
  // Core and strength have no 'part', so +1 leaves them as they are.
  const session = adjust ? { ...source, items: source.items.map(i => adjustItem(i, adjust)) } : source;
  return { kind, id: source.id, date, session, adjust };
}

export function buildPlan(program, gates = {}) {
  const src = weekSources(program, gates);
  const weeks = program.weeks.map(slot => {
    const from = program.weeks.find(w => w.week === src[slot.week]);
    const shift = (slot.week - from.week) * 7;
    const adjust = Number(from.ramadan) - Number(slot.ramadan) === 0 ? 0 : from.ramadan ? 1 : -1;
    const events = [];
    for (const [kind, list] of [['pool', from.sessions], ['core', from.core_sessions], ['strength', from.strength_sessions]])
      for (const s of list) events.push(buildEvent(program, kind, s, addDays(s.date, shift), adjust));
    if (program.race_day.date >= slot.date_from && program.race_day.date <= slot.date_to)
      events.push(buildEvent(program, 'race', program.race_day, program.race_day.date));
    events.sort((a, b) => a.date.localeCompare(b.date));
    return { week: slot.week, source: from.week, repeated: from.week !== slot.week,
      ramadan: slot.ramadan, date_from: slot.date_from, date_to: slot.date_to, events };
  });
  return { weeks, events: weeks.flatMap(w => w.events), src };
}

// Gates that exist in this plan: the phase whose check week sits in that slot.
export function gateSlots(program, plan) {
  const out = [];
  for (const w of plan.weeks) {
    const phase = program.phases.find(p => p.gate.check_in_week === w.source);
    if (!phase || (w.source === 9 && w.week !== 9)) continue;
    out.push({ slot: w.week, phase, openFrom: addDays(w.date_from, 5) });
  }
  return out;
}

// One entry per thing to tick in a pool item.
export function repsOf(item) {
  const out = [];
  const grouped = item.rep_unit === 'breath' && !item.rest_between_reps_s;
  const perSet = grouped ? 1 : item.reps_per_set;
  const segs = item.segments || [null];
  for (let s = 0; s < item.sets; s++)
    for (let r = 0; r < perSet; r++)
      segs.forEach((g, k) => {
        let rest;
        if (k < segs.length - 1) rest = item.rest_between_segments_s;
        else if (r < perSet - 1) rest = item.rest_between_reps_s;
        else if (s < item.sets - 1) rest = item.rest_between_sets_s ?? item.rest_between_reps_s;
        else rest = item.rest_after_s;
        out.push({
          key: `${s}.${r}.${k}`, set: s, rep: r, grouped, breaths: grouped ? item.reps_per_set : null,
          label: g ? g.label_ar : null,
          distance: g ? g.distance_m : (item.rep_distance_m || 0),
          duration: item.rep_unit === 's' ? item.rep_duration_s : null,
          target: (g && g.effort_target) || item.effort_target,
          rest,
        });
      });
  return out;
}

export function tickedMetres(session, log) {
  let m = 0;
  session.items.forEach((it, i) => {
    const done = log?.items?.[i]?.reps || {};
    for (const r of repsOf(it)) if (done[r.key]?.done) m += r.distance;
  });
  return m;
}
export const sessionMetres = s => s.total_distance_m ?? s.items.reduce((a, i) => a + i.total_distance_m, 0);
export function doneMetres(session, log) {
  if (!log || log.status === 'skipped') return 0;
  const t = tickedMetres(session, log);
  return log.status === 'done' ? Math.max(t, sessionMetres(session)) : t;
}

export function effortAdvice(program, effort, target) {
  return program.effort_scale.rules.filter(r =>
    (r.when === 'actual_above_target_max' && effort - target.max >= r.by_at_least) ||
    (r.when === 'actual_below_target_min' && target.min - effort >= r.by_at_least) ||
    (r.when === 'actual_at_least' && effort >= r.value)).map(r => r.advice_ar);
}

// Progression: all sets at target reps with enough reps in reserve -> add 1–2 kg.
export function suggestion(rule, item, entry) {
  if (!entry?.sets) return null;
  const sets = entry.sets.filter(s => s && s.done);
  if (!sets.length) return null;
  const weight = Math.max(...sets.map(s => Number(s.kg) || 0));
  const all = sets.length >= item.sets && sets.every(s => Number(s.reps) >= item.reps);
  if (!all || !(entry.rir >= rule.reps_in_reserve_min)) return { up: false, weight };
  if (!weight) return { up: true, weight, text: rule.fallback_ar };
  return { up: true, weight, from: weight + rule.add_kg.min, to: weight + rule.add_kg.max };
}

// Status of a calendar day from what was planned and what was logged.
export function dayStatus(planned, logs) {
  if (!logs.length) return planned.length ? 'planned' : 'rest';
  if (logs.every(l => l.status === 'skipped')) return 'skipped';
  const covered = planned.every(e => logs.some(l => l.kind === e.kind && l.status === 'done'));
  return covered && logs.every(l => l.status === 'done') ? 'done' : 'partial';
}
