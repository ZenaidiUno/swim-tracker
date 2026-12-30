// Today, gates, body, progress, race, info, settings.
import { esc, ltr, fmtDate, mmss, parseMmss, num, list } from './util.js';
import { addDays, gateSlots, dayStatus, doneMetres, sessionMetres, buildPlan, RAMADAN_TIME } from './plan.js';
import { P, today, plan, getLog, allLogs, eventFor, weekOf, mondayOf, db, isFinished } from './state.js';
import { KIND, STATUS, title, ytLinks, stopList, exercise } from './views-session.js';
import { lineChart, barPairs } from './charts.js';

const eventRow = e => {
  const log = getLog(e.date, e.kind);
  const extra = e.kind === 'pool' || e.kind === 'race' ? `${sessionMetres(e.session)} م` : `${e.session.minutes} د`;
  return `<a class="card link" href="#/s/${e.date}/${e.kind}"><span><b>${KIND[e.kind]}</b> · ${esc(title(e))}<br><small>${extra}</small></span>
    <span class="st ${log?.status || ''}">${log?.status ? STATUS[log.status] : log ? 'بدأت' : '‹'}</span></a>`;
};

function restNote(date) {
  const day = P().schedule.days[(new Date(date + 'T00:00:00Z').getUTCDay() + 6) % 7];
  const w = weekOf(date);
  if (!w) return null;
  const text = day[w === 1 ? 'week_1_ar' : w <= 3 ? 'weeks_2_3_ar' : 'from_week_4_ar'];
  return /سباحة:|بطن|قوة/.test(text) ? 'راحة' : text;
}

const photoDue = () => P().measurements.photos.dates.filter(d => d <= today() && !db.get('photo:' + d));

const pendingGates = () => gateSlots(P(), plan()).filter(g => g.openFrom <= today() && !db.get('gate:' + g.slot)?.submitted);

export function todayView() {
  const t = today(), p = plan(), here = p.events.filter(e => e.date === t);
  let html = `<header><h1>اليوم</h1><p>${esc(fmtDate(t))}${weekOf(t) ? ` · الأسبوع ${weekOf(t)}` : ''}
    ${p.weeks.find(w => w.week === weekOf(t))?.ramadan ? '<span class="badge">🌙 رمضان</span>' : ''}</p></header>`;
  for (const d of photoDue()) html += `<a class="alert soft" href="#/body">📷 تذكير: صور ${esc(fmtDate(d))}</a>`;
  for (const g of pendingGates()) html += `<a class="alert soft" href="#/gates">✅ ${esc(g.phase.gate.title_ar)} (نهاية الأسبوع ${g.slot})</a>`;
  if (here.length) html += here.map(eventRow).join('');
  else {
    const note = restNote(t);
    if (note) html += `<div class="card"><b>${esc(note)}</b></div>`;
    const next = p.events.find(e => e.date > t);
    if (next) html += `<h2>القادم: ${esc(fmtDate(next.date))}</h2>` + p.events.filter(e => e.date === next.date).map(eventRow).join('');
    else html += '<p>خلص البرنامج 🎉</p>';
  }
  const light = getLog(t, 'light');
  html += `<a class="btn wide" href="#/s/${t}/light">حصة خفيفة (25 د)${light?.status ? ` · ${STATUS[light.status]}` : ''}</a>
    <a class="btn wide" href="#/gates">اختبارات المراحل</a>
    <p class="note">الخطوات اليومية: ${P().program.daily_steps_target.min}–${P().program.daily_steps_target.max} · <a href="#/body">سجّل</a></p>`;
  return { html };
}

// Days with plan or logs, for a single date.
export function dayView(date) {
  const planned = plan().events.filter(e => e.date === date);
  const extra = allLogs().filter(l => l.date === date && !planned.some(e => e.kind === l.kind)).map(l => eventFor(date, l.kind)).filter(Boolean);
  return { html: `<header><h1>${esc(fmtDate(date))}</h1></header>${[...planned.map(e => eventFor(date, e.kind)), ...extra].map(e =>
    e.kind === 'light' ? `<a class="card link" href="#/s/${date}/light"><b>${KIND.light}</b></a>` : eventRow(e)).join('') || `<p>${esc(restNote(date) || 'ما فيه شي')}</p>`}
    <a class="btn wide" href="#/s/${date}/light">حصة خفيفة (25 د)</a>` };
}

export function gatesView() {
  const gs = gateSlots(P(), plan()), p = P();
  const final = p.phases.find(x => x.gate.check_in_week === null);
  const card = (slot, phase, open) => {
    const rec = db.get('gate:' + slot) || { ticks: [] }, g = phase.gate;
    const failed = rec.submitted && !g.items_ar.every((_, i) => rec.ticks[i]);
    return `<form class="card" data-slot="${slot}"><h2>${esc(g.title_ar)}</h2>
      <p>${slot === 'final' ? 'بعد يوم السباق' : `نهاية الأسبوع ${slot}${open ? '' : ' (لسه ما جاء وقته)'}`}</p>
      ${g.items_ar.map((x, i) => `<label class="check"><input type="checkbox" data-i="${i}" ${rec.ticks[i] ? 'checked' : ''} ${open ? '' : 'disabled'}><span>${esc(x)}</span></label>`).join('')}
      ${open && slot !== 'final' ? '<button class="primary wide">اعتمد النتيجة</button>' : ''}
      ${failed && g.if_not_ar ? `<div class="alert soft">${esc(g.if_not_ar)}</div>` : ''}
      ${rec.submitted && !failed ? '<p class="saved">✓ جاهز</p>' : ''}
      ${g.after_ar ? `<p class="note">${esc(g.after_ar)}</p>` : ''}</form>`;
  };
  return {
    html: `<header><h1>اختبارات المراحل</h1></header>
      <p class="note">رمضان والعيد والسباق تواريخها ثابتة: إعادة أسبوع تاخذ مكان الأسبوع اللي بعده.</p>
      ${gs.map(g => card(g.slot, g.phase, g.openFrom <= today())).join('')}
      ${card('final', final, p.race_day.date <= today())}`,
    bind(root, rerender) {
      root.onchange = e => {
        const slot = e.target.closest('form')?.dataset.slot;
        if (!slot) return;
        const rec = structuredClone(db.get('gate:' + slot)) || { ticks: [], submitted: false };
        const n = e.target.closest('form').querySelectorAll('input').length;
        rec.ticks = Array.from({ length: n }, (_, i) => !!e.target.closest('form').querySelector(`[data-i="${i}"]`).checked);
        rec.submitted = false; // changing a tick needs a new confirmation
        db.put('gate:' + slot, rec);
        rerender();
      };
      root.onsubmit = e => {
        e.preventDefault();
        const form = e.target, slot = form.dataset.slot;
        const ticks = [...form.querySelectorAll('input')].map(x => x.checked);
        if (!ticks.every(Boolean) && !confirm('فيه بنود غير محققة. بيتعدّل الجدول حسب قاعدة المرحلة. متأكد؟')) return;
        db.put('gate:' + slot, { ticks, submitted: true });
        rerender();
      };
    },
  };
}

// ---------- body ----------
const checkpointValues = c => db.get('check:' + c.id) || c.values || {};

export function bodyView(sel) {
  const m = P().measurements, t = today(), nut = P().nutrition;
  const fields = m.inbody_fields, monday = mondayOf(t);
  const daily = db.entries('daily:').map(([k, v]) => ({ date: k.slice(6), ...v })).sort((a, b) => a.date.localeCompare(b.date));
  const weekly = db.entries('weekly:').map(([k, v]) => ({ date: k.slice(7), ...v })).sort((a, b) => a.date.localeCompare(b.date));
  const series = key => {
    const pts = new Map();
    for (const c of m.checkpoints) { const v = checkpointValues(c)[key]; if (v != null) pts.set(c.date, v); }
    for (const w of weekly) if (w[key] != null) pts.set(w.date, w[key]);
    return [...pts].sort().map(([date, value]) => ({ date, value }));
  };
  const input = (name, label, v, extra = 'inputmode="decimal"') => `<label>${esc(label)}<input name="${name}" ${extra} value="${esc(v ?? '')}"></label>`;
  const first = key => series(key)[0], last = key => series(key).at(-1);
  const day = daily.find(d => d.date === t) || {};
  const wk = db.get('weekly:' + monday) || {};
  const steps = P().program.daily_steps_target;
  const html = `<header><h1>الجسم</h1></header>
  <form class="card" data-f="daily"><h2>اليوم</h2>
    <label>التاريخ<input type="date" name="date" value="${t}" max="${t}"></label>
    ${input('steps', `الخطوات (الهدف ${steps.min}–${steps.max})`, day.steps, 'inputmode="numeric"')}
    ${input('sleep', `ساعات النوم (على الأقل ${P().program.sleep_hours_min})`, day.sleep)}
    <button class="primary wide">حفظ</button></form>
  <form class="card" data-f="weekly"><h2>قياس الاثنين</h2><p>${esc(m.weekly.when_ar)}</p>
    <label>الاثنين<input type="date" name="date" value="${monday}" step="7" min="2026-12-28"></label>
    ${input('weight_kg', 'الوزن (كجم)', wk.weight_kg)}${input('waist_cm', 'محيط البطن (سم)', wk.waist_cm)}
    <button class="primary wide">حفظ</button></form>
  <div class="card"><h2>البداية مقابل الآن</h2><table><tr><th></th><th>البداية</th><th>آخر قياس</th><th>الفرق</th></tr>
    ${fields.map(f => { const a = first(f.id), b = last(f.id); const d = a && b && b.date !== a.date ? Math.round((b.value - a.value) * 10) / 10 : null;
      return `<tr><th>${esc(f.label_ar)}</th><td>${a?.value ?? '—'}</td><td>${b && b !== a && b.date !== a.date ? b.value : '—'}</td><td>${d == null ? '—' : ltr((d > 0 ? '+' : '') + d)}</td></tr>`; }).join('')}</table></div>
  <div class="card"><h2>الوزن (كجم)</h2>${lineChart(series('weight_kg'))}</div>
  <div class="card"><h2>محيط البطن (سم)</h2>${lineChart(series('waist_cm'))}</div>
  <div class="card"><h2>الخطوات</h2>${lineChart(daily.filter(d => d.steps != null).map(d => ({ date: d.date, value: d.steps })))}</div>
  <div class="card"><h2>النوم (ساعات)</h2>${lineChart(daily.filter(d => d.sleep != null).map(d => ({ date: d.date, value: d.sleep })))}</div>
  <h2>قياسات InBody</h2><p class="note">${esc(m.how_ar)}</p>
  ${m.checkpoints.map(c => `<details class="card" ${sel === c.id ? 'open' : ''}><summary>${esc(c.label_ar)} · ${esc(fmtDate(c.date))}</summary>
    <form data-f="check" data-id="${c.id}">${fields.map(f => input(f.id, f.label_ar, checkpointValues(c)[f.id])).join('')}<button class="primary wide">حفظ</button></form></details>`).join('')}
  <div class="card"><h2>الصور</h2><p>${esc(m.photos.views_ar.join('، '))} · ${esc(m.photos.how_ar)}</p>
    <p class="note">احفظ الصور في تطبيق الصور، وهنا بس علّم إنك صورت.</p>
    ${m.photos.dates.map(d => `<label class="check"><input type="checkbox" data-photo="${d}" ${db.get('photo:' + d) ? 'checked' : ''}><span>${esc(fmtDate(d))}${d <= t && !db.get('photo:' + d) ? ' 🔔' : ''}</span></label>`).join('')}</div>
  <div class="card"><h2>التغذية</h2>${list(nut.points_ar)}<p class="note">${esc(nut.abs_note_ar)}</p></div>`;
  return {
    html,
    bind(root, rerender) {
      root.onchange = e => {
        const d = e.target.dataset.photo;
        if (d) { e.target.checked ? db.put('photo:' + d, true) : db.del('photo:' + d); return rerender(); }
        const f = e.target.closest('form');
        if (e.target.name === 'date' && f) { // load saved values for the picked date
          const rec = db.get(`${f.dataset.f}:${f.dataset.f === 'weekly' ? mondayOf(e.target.value) : e.target.value}`) || {};
          f.querySelectorAll('input:not([type=date])').forEach(x => { x.value = rec[x.name] ?? ''; });
        }
      };
      root.onsubmit = e => {
        e.preventDefault();
        const f = e.target, data = new FormData(f), rec = {};
        for (const [k, v] of data) if (k !== 'date') {
          if (v.trim() && (num(v) == null || num(v) < 0)) return alert('رقم غير صحيح');
          rec[k] = num(v);
        }
        if (f.dataset.f === 'check') db.put('check:' + f.dataset.id, rec);
        else {
          if (!data.get('date')) return alert('اختر التاريخ');
          const date = f.dataset.f === 'weekly' ? mondayOf(data.get('date')) : data.get('date');
          db.put(`${f.dataset.f}:${date}`, rec);
        }
        rerender();
      };
    },
  };
}

// ---------- progress ----------
function bestTime(filter) {
  const logs = allLogs().filter(filter).sort((a, b) => a.date.localeCompare(b.date));
  for (const l of logs.reverse()) {
    const ev = eventFor(l.date, l.kind);
    const i = ev?.session.items.findIndex(it => it.record_time);
    const t = l.items?.[i]?.times;
    if (t?.length) return t.at(-1);
  }
  return null;
}
export const time100 = () => bestTime(l => l.kind === 'pool' && l.sourceId === P().race_day.compare_with_session_id);
export const raceTime = () => bestTime(l => l.kind === 'race');

let query = '';
export function progressView() {
  const p = plan(), logs = allLogs(), t = today();
  const months = ['2027-01', '2027-02', '2027-03', '2027-04'];
  for (const l of logs) if (!months.includes(l.date.slice(0, 7))) months.push(l.date.slice(0, 7));
  months.sort();
  const mf = new Intl.DateTimeFormat('ar-u-nu-latn-ca-gregory', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const calendar = months.map(mo => {
    const start = mo + '-01', offset = (new Date(start + 'T00:00:00Z').getUTCDay() + 6) % 7;
    let cells = '<i></i>'.repeat(offset);
    for (let d = start; d.startsWith(mo); d = addDays(d, 1)) {
      const s = dayStatus(p.events.filter(e => e.date === d), logs.filter(l => l.date === d && l.status));
      const mark = { done: '✓', partial: '◐', skipped: '✕', planned: '•', rest: '' }[s];
      cells += `<a href="#/day/${d}" class="${s} ${d === t ? 'today' : ''}" aria-label="${d} ${STATUS[s] || ''}">${+d.slice(8)}<small>${mark}</small></a>`;
    }
    return `<h3>${esc(mf.format(new Date(start + 'T00:00:00Z')))}</h3><div class="cal">${['ن','ث','ر','خ','ج','س','ح'].map(x => `<b>${x}</b>`).join('')}${cells}</div>`;
  }).join('');

  const metres = p.weeks.map(w => {
    const planned = w.events.filter(e => e.kind === 'pool' || e.kind === 'race').reduce((a, e) => a + sessionMetres(e.session), 0);
    const done = logs.filter(l => ['pool', 'race', 'light'].includes(l.kind) && l.date >= w.date_from && l.date <= w.date_to)
      .reduce((a, l) => a + doneMetres(eventFor(l.date, l.kind)?.session || { items: [] }, l), 0);
    return { label: String(w.week), a: planned, b: done };
  });

  const efforts = logs.filter(l => ['pool', 'race', 'light'].includes(l.kind)).sort((a, b) => a.date.localeCompare(b.date)).map(l => {
    const reps = Object.values(l.items || {}).flatMap(i => Object.values(i.reps || {})).filter(r => r.effort && r.target);
    if (!reps.length) return null;
    const avg = f => Math.round(reps.reduce((a, r) => a + f(r), 0) / reps.length * 10) / 10;
    return { date: l.date, actual: avg(r => r.effort), target: avg(r => (r.target.min + r.target.max) / 2) };
  }).filter(Boolean);

  const a = time100(), b = raceTime();
  const notes = () => {
    const found = logs.filter(l => l.notes?.trim() && l.notes.toLowerCase().includes(query.trim().toLowerCase())).sort((x, y) => y.date.localeCompare(x.date));
    return found.map(l => `<a class="card link" href="#/s/${l.date}/${l.kind}"><span><b>${esc(fmtDate(l.date))}</b> · ${KIND[l.kind]}<br>${esc(l.notes)}</span></a>`).join('') || '<p>ما فيه ملاحظات</p>';
  };
  return {
    html: `<header><h1>التقدم</h1></header>
    <div class="tiles"><div class="card"><small>100 م (الأسبوع 5)</small><b>${a ? ltr(mmss(a)) : '—'}</b></div>
      <div class="card"><small>100 م (السباق)</small><b>${b ? ltr(mmss(b)) : '—'}</b></div>
      <div class="card"><small>الفرق (ث)</small><b>${a && b ? ltr((b - a > 0 ? '+' : '') + (b - a)) : '—'}</b></div></div>
    <div class="card"><h2>التقويم</h2><p class="legend">✓ تمت · ◐ جزئية · ✕ ملغاة · • مخططة</p>${calendar}</div>
    <div class="card"><h2>أمتار المسبح لكل أسبوع</h2>${barPairs(metres, 'المخطط', 'المنجز', 'الأسبوع')}</div>
    <div class="card"><h2>متوسط الجهد مقابل الهدف</h2>${lineChart(efforts.map(e => ({ date: e.date, value: e.actual })), { second: efforts.map(e => ({ date: e.date, value: e.target })), names: ['الفعلي', 'الهدف'], domain: [1, 10] })}</div>
    <a class="btn wide" href="#/gates">اختبارات المراحل</a>
    <h2>ملاحظاتي</h2><input id="q" type="search" placeholder="ابحث في الملاحظات" value="${esc(query)}"><div id="notes">${notes()}</div>`,
    bind(root) {
      root.oninput = e => { if (e.target.id === 'q') { query = e.target.value; root.querySelector('#notes').innerHTML = notes(); } };
    },
  };
}

// ---------- race ----------
export function raceView() {
  const r = P().race_day, h = r.handicap_challenge, mine = raceTime() ?? time100();
  return {
    html: `<header><h1>${esc(r.title_ar)}</h1><p>${esc(fmtDate(r.date))}</p></header>
    <p>${esc(r.goal_ar)}</p>
    <a class="btn primary wide" href="#/s/${r.date}/race">افتح حصة السباق (مع ساعة الإيقاف)</a>
    <div class="alert soft">${esc(r.warning_ar)}</div>
    <div class="card"><h2>الجدول الزمني</h2><dl>${r.timeline_ar.map(t => `<dt>${esc(t.when)}</dt><dd>${esc(t.what)}</dd>`).join('')}</dl></div>
    <div class="card"><h2>خطة السرعة</h2><ul>${r.pacing_ar.map(p => `<li>الطول ${p.lengths.join(' و ')}: جهد ${p.effort ?? `${p.effort_min}–${p.effort_max}`}. ${esc(p.tip)}</li>`).join('')}</ul></div>
    <p class="note">${esc(r.final_measurement_ar)}</p>
    <div class="card"><h2>${esc(h.title_ar)}</h2><p>${esc(h.intro_ar)}</p>${list(h.steps_ar, 'ol')}<p>${esc(h.outro_ar)}</p>
      <label>وقتي<input id="mine" dir="ltr" inputmode="numeric" placeholder="mm:ss" value="${mine ? mmss(mine) : ''}"></label>
      <label>وقت المنافس<input id="opp" dir="ltr" inputmode="numeric" placeholder="mm:ss"></label>
      <p id="head" class="big" aria-live="polite"></p></div>`,
    bind(root) {
      root.oninput = () => {
        const a = parseMmss(root.querySelector('#mine').value), b = parseMmss(root.querySelector('#opp').value);
        root.querySelector('#head').innerHTML = a == null || b == null ? ''
          : a >= b ? `فارق البداية: ${ltr(mmss(a - b))} — أنت تنطلق أول` : `أنت أسرع: المنافس ينطلق قبلك بـ ${ltr(mmss(b - a))}`;
      };
    },
  };
}

// ---------- info & settings ----------
export function infoView() {
  const p = P(), e = p.effort_scale, s = p.safety, h = p.how_to_read_ar;
  const sec = (t, body, open) => `<details class="card" ${open ? 'open' : ''}><summary>${t}</summary>${body}</details>`;
  return { html: `<header><h1>معلومات</h1></header>
    <a class="btn danger wide" href="tel:${esc(s.emergency_phone)}">☎ طوارئ ${esc(s.emergency_phone)}</a>
    ${sec('مقياس الجهد', `<p>${esc(e.rate_when_ar)}</p><table>${e.levels.map(l => `<tr><th>${l.min}–${l.max}</th><td>${esc(l.feel_ar)}<br><small>${esc(l.talk_test_ar)}</small></td></tr>`).join('')}</table>${list(e.rules.map(r => r.advice_ar))}`)}
    ${sec('كيف تقرأ الجداول', list(Object.values(h)))}
    ${sec('السلامة', `${stopList()}<h3>كل حصة</h3>${list(s.every_session_ar)}<h3>الركبة</h3>${list(s.knee_ar)}<h3>راجع الدكتور قبل أول حصة إذا</h3>${list(s.see_doctor_before_first_session_if_ar)}<p>${esc(s.medical_check_ar)}</p>`)}
    ${sec('أخطاء شائعة', p.common_mistakes_ar.map(m => `<h3>${m.top ? '⭐ ' : ''}${esc(m.mistake)}</h3><p>${esc(m.why)}<br><b>${esc(m.fix)}</b></p>`).join(''))}
    ${sec('YouTube أهم 5', p.youtube_top5.map(y => `<p>${esc(y.why_ar)}<br><small>${ltr(y.en)}</small></p>${ytLinks(y.en, y.it)}`).join(''))}
    ${sec('رمضان', `<p>${esc(p.ramadan.advice_ar)}</p><p>وقت السباحة: ${ltr(RAMADAN_TIME)}</p><p>${esc(e.ramadan_note_ar)}</p>`)}
    ${sec('الأدوات', list(p.equipment.map(x => `${x.name_ar} (${x.name_en} / ${x.name_it}) — من الأسبوع ${x.from_week}${x.note_ar ? ` · ${x.note_ar}` : ''}`)) + `<p>${esc(p.equipment_note_ar)}</p>`)}
    <div class="card"><h2>النسخ الاحتياطي</h2><p>آخر تصدير: ${esc(localStorage.getItem('exported') || 'ولا مرة')}</p>
      <button class="primary wide" data-act="export">تصدير كل البيانات (JSON)</button>
      <label class="btn wide">استيراد نسخة أو ملف البرنامج<input type="file" id="import" accept=".json,application/json" hidden></label></div>` };
}
