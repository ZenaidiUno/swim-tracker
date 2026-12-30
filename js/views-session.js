// Pool / light / race player, and the core & strength checklist.
import { esc, ltr, fmtDate, mmss, parseMmss, num, list } from './util.js';
import { repsOf, effortAdvice, effortText, suggestion, tickedMetres, sessionMetres, RAMADAN_TIME, AFTER_RAMADAN_TIME } from './plan.js';
import { P, eventFor, ensureLog, saveLog, allLogs, plan, weekOf, getLog } from './state.js';
import { countdown, stopCountdown, unlockAudio } from './timers.js';

export const KIND = { pool: 'سباحة', core: 'بطن', strength: 'قوة', light: 'حصة خفيفة', race: 'يوم السباق' };
export const STATUS = { done: 'تمت', partial: 'جزئية', skipped: 'ملغاة' };
export const exercise = id => P().exercises.find(e => e.id === id);
const yt = q => `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;
export const ytLinks = (en, it) => `<div class="row">
  <a class="btn" target="_blank" rel="noopener" href="${yt(en)}">YouTube ${ltr('EN')}</a>
  <a class="btn" target="_blank" rel="noopener" href="${yt(it)}">YouTube ${ltr('IT')}</a></div>`;
export const title = ev => ev.kind === 'core' ? P().core_routine.title_ar
  : ev.kind === 'strength' ? P().strength_routine.title_ar : ev.session.title_ar;

const names = id => {
  const e = exercise(id);
  return e ? `<span class="names">${ltr(e.name_en)}</span><span class="names">${ltr(e.name_it)}</span>` : '';
};
export function exerciseDetails(id) {
  const e = exercise(id);
  if (!e) return '';
  return `<div class="how"><b>${esc(e.name_ar)}</b>${names(id)}<p>${esc(e.how_and_why_ar)}</p>${ytLinks(e.youtube_query_en, e.youtube_query_it)}</div>`;
}
export const stopList = () => {
  const s = P().safety;
  return `<div class="alert"><h3>⛔ وقّف فوراً إذا حسيت بـ</h3>${list(s.stop_immediately_ar)}<p>${esc(s.emergency_ar)}</p>
    <a class="btn danger" href="tel:${esc(s.emergency_phone)}">اتصل ${esc(s.emergency_phone)}</a></div>`;
};

function header(ev) {
  const w = weekOf(ev.date), slot = plan().weeks.find(x => x.week === w);
  const ramadan = slot?.ramadan && ev.kind !== 'light';
  const source = plan().events.find(e => e.date === ev.date && e.kind === ev.kind);
  return `<header><h1>${esc(title(ev))}</h1>
    <p>${esc(fmtDate(ev.date))}${w ? ` · الأسبوع ${w}` : ''}
    ${ramadan ? `<span class="badge">🌙 رمضان${ev.kind === 'pool' ? ' · ' + ltr(RAMADAN_TIME) : ''}</span>` : ''}
    ${slot?.repeated && source ? `<span class="badge">إعادة الأسبوع ${slot.source}</span>` : ''}
    ${ev.adjust < 0 ? '<span class="badge">الجهد أقل بدرجة</span>' : ''}
    ${ev.adjust > 0 && ev.kind === 'pool' ? `<span class="badge">🕕 ${ltr(AFTER_RAMADAN_TIME)} · جهد عادي</span>` : ''}</p></header>`;
}

// ---------- swim-style player (pool, light, race) ----------
const ui = { open: new Set(), tired: null, stop: false, advice: null, watch: null };
export function resetPlayerUi() { ui.open.clear(); ui.tired = null; ui.stop = false; ui.advice = null; ui.watch = null; }

function repRow(i, r, n, entry, item) {
  const st = entry.reps?.[r.key] || {};
  const lbl = r.grouped ? `المجموعة ${r.set + 1}: ${r.breaths} أنفاس`
    : `${item.sets > 1 ? `م${r.set + 1} · ` : ''}${r.label ? esc(r.label) : `تكرار ${n + 1}`}`;
  return `<div class="rep ${st.done ? 'done' : ''}">
    <div class="row between"><span>${lbl}</span><span class="row">
    ${r.duration && !st.done ? `<button data-act="work" data-i="${i}" data-sec="${r.duration}">▶ ${ltr(mmss(r.duration))}</button>` : ''}
    <button class="tick" data-act="rep" data-i="${i}" data-r="${r.key}" aria-pressed="${!!st.done}">${st.done ? '✓ تم' : 'تم'}</button></span></div>
    ${st.done ? `<div class="efforts" role="group" aria-label="الجهد">${[1,2,3,4,5,6,7,8,9,10].map(e =>
      `<button data-act="effort" data-i="${i}" data-r="${r.key}" data-e="${e}" class="${st.effort === e ? 'on' : ''} ${e >= 9 ? 'hot' : ''}">${e}</button>`).join('')}</div>` : ''}
    ${ui.advice?.i === i && ui.advice.r === r.key ? `<div class="advice">${list(ui.advice.text)}</div>` : ''}
  </div>`;
}

function stopwatch(i, entry) {
  const running = ui.watch?.i === i;
  return `<div class="watch"><div class="wnum" id="w${i}">${running ? '' : '0:00.0'}</div>
    <div class="row"><button class="primary" data-act="watch" data-i="${i}">${running ? '⏹ إيقاف وحفظ' : '⏱ ابدأ التوقيت'}</button></div>
    <div class="row"><input id="m${i}" inputmode="numeric" placeholder="mm:ss" dir="ltr" aria-label="وقت يدوي"><button data-act="manual" data-i="${i}">أضف الوقت</button></div>
    ${(entry.times || []).map((t, k) => `<div class="row between time"><b>${ltr(mmss(t))}</b><button data-act="deltime" data-i="${i}" data-k="${k}">حذف</button></div>`).join('')}</div>`;
}

function tiredPanel(item) {
  const f = P().fallback_plan;
  const subs = item ? [item.exercise_id, ...(item.segments || []).map(s => s.exercise_id)] : [];
  const found = f.substitutions.filter(s => subs.includes(s.from));
  return `<div class="alert soft"><h3>تعبان؟ انزل درجة وحدة بالترتيب</h3><p>${esc(f.intro_ar)}</p>
    <ol>${f.steps_ar.map(s => `<li><b>${esc(s.title)}</b>: ${esc(s.detail)}</li>`).join('')}</ol>
    <h4>البدائل${item ? ` لـ ${esc(item.label_ar)}` : ''}</h4>
    ${found.length ? found.map(s => `<p>${esc(s.text_ar)}</p>${s.to.map(exerciseDetails).join('')}`).join('') : '<p>ما فيه بديل مسجّل لهذا التمرين.</p>'}
    ${list(f.rules_ar)}<div class="row"><a class="btn" href="#/s/${ui.tired.date}/light">الحصة الخفيفة</a><button data-act="tired">إغلاق</button></div></div>`;
}

export function playerView(ev) {
  const log = ensureLog(ev), s = ev.session, race = P().race_day;
  const total = sessionMetres(s);
  // Current exercise = first item with something left to tick.
  const cur = s.items.findIndex((it, i) => repsOf(it).some(r => !log.items[i]?.reps?.[r.key]?.done));
  let html = header(ev), part = null;
  html += `<div class="total">المجموع <b>${total} م</b> · سبحت <b>${tickedMetres(s, log)} م</b></div>`;
  if (s.notes_ar?.length) html += `<div class="note">${list(s.notes_ar)}</div>`;
  if (ev.kind === 'race') html += `<div class="alert soft"><p>${esc(race.goal_ar)}</p><p>${esc(race.warning_ar)}</p></div>
    <h2>الجدول الزمني</h2><dl>${race.timeline_ar.map(t => `<dt>${esc(t.when)}</dt><dd>${esc(t.what)}</dd>`).join('')}</dl>
    <h2>خطة السرعة</h2><ul>${race.pacing_ar.map(p => `<li>الطول ${p.lengths.join(' و ')}: جهد ${p.effort ?? `${p.effort_min}–${p.effort_max}`}. ${esc(p.tip)}</li>`).join('')}</ul>`;
  if (ev.kind !== 'light') html += `<a class="btn wide" href="#/s/${ev.date}/light">حصة خفيفة (25 د)</a>`;
  s.items.forEach((it, i) => {
    if (it.part !== part) { part = it.part; html += `<h2>${esc(it.part_ar)}</h2>`; }
    const entry = log.items[i] || {}, d = it.display_ar;
    html += `<section class="card ${i === cur ? 'current' : ''}" id="item${i}">
      <button class="cardhead" data-act="open" data-i="${i}" aria-expanded="${ui.open.has(i)}">
        <span class="label">${esc(it.label_ar)}</span>
        ${(it.segments ? it.segments.map(g => g.exercise_id) : [it.exercise_id]).map(names).join('')}
        <span class="qty">${esc(d.quantity)}</span></button>
      <dl class="facts">
        <dt>الوقفة بين التكرارات</dt><dd>${esc(d.rest_between_reps)}</dd>
        <dt>بين المجموعات</dt><dd>${esc(d.rest_between_sets)}</dd>
        <dt>الأدوات</dt><dd>${esc(d.equipment)}</dd>
        <dt>الجهد المطلوب</dt><dd>${esc(d.effort)}</dd></dl>
      ${it.note_ar ? `<p class="note">${esc(it.note_ar)}</p>` : ''}
      ${it.alternative_exercise_id ? `<p class="note">البديل: ${esc(exercise(it.alternative_exercise_id)?.name_ar)}</p>` : ''}
      ${ui.open.has(i) ? [...new Set([...(it.segments ? it.segments.map(g => g.exercise_id) : [it.exercise_id]), it.alternative_exercise_id])].filter(Boolean).map(exerciseDetails).join('') : ''}
      ${repsOf(it).map((r, n) => repRow(i, r, n, entry, it)).join('')}
      ${it.record_time ? stopwatch(i, entry) : ''}
    </section>`;
  });
  html += `${finishForm(ev, log, true)}
    ${ui.tired ? tiredPanel(s.items[cur]) : ''}
    <button class="fab" data-act="tired">😮‍💨 أنا تعبان</button>
    ${ui.stop ? `<div class="modal"><div>${stopList()}<button class="wide" data-act="closestop">فهمت</button></div></div>` : ''}`;
  return html;
}

function finishForm(ev, log, swim) {
  const opt = (name, v, label) => `<label class="chip"><input type="radio" name="${name}" value="${v}" ${String(log[name]) === String(v) ? 'checked' : ''}><span>${label}</span></label>`;
  return `<form id="finish" class="card"><h2>إنهاء الحصة</h2>
    ${log.status ? `<p class="saved">✓ محفوظة: ${STATUS[log.status]}</p>` : ''}
    <fieldset><legend>الحالة</legend>${opt('status', 'done', 'تمت')}${swim ? opt('status', 'partial', 'جزئية') : ''}${opt('status', 'skipped', 'ملغاة')}</fieldset>
    ${swim ? `<fieldset><legend>الجهد العام</legend>${[1,2,3,4,5,6,7,8,9,10].map(e => opt('effort', e, e)).join('')}</fieldset>
    <fieldset><legend>الركبة</legend>${opt('knee', 'fine', 'تمام')}${opt('knee', 'tight', 'شد')}${opt('knee', 'pain', 'ألم')}</fieldset>
    <div id="kneeadvice" class="alert" ${log.knee === 'pain' ? '' : 'hidden'}><h3>ألم في الركبة</h3>${list(P().safety.knee_ar)}</div>` : ''}
    <label>ملاحظات<textarea name="notes" rows="3">${esc(log.notes)}</textarea></label>
    <button class="primary wide">حفظ</button></form>`;
}

// ---------- core & strength checklist ----------
const lastEntry = (date, kind, exId) => allLogs()
  .filter(l => l.kind === kind && l.date < date && l.byExercise?.[exId]?.sets?.some(s => s?.done))
  .sort((a, b) => b.date.localeCompare(a.date))[0];

export function checklistView(ev) {
  const log = ensureLog(ev), strength = ev.kind === 'strength';
  const routine = strength ? P().strength_routine : P().core_routine;
  let html = header(ev) + `<p>${ev.session.minutes} د · ${esc(ev.session.when_ar)}</p><p class="note">${esc(routine.rules_ar)}</p>`;
  if (strength) html += `<p class="note">${esc(routine.progression_ar)}</p><p class="note">${esc(routine.knee_ar)}</p>`;
  ev.session.items.forEach((it, i) => {
    const ex = exercise(it.exercise_id);
    const entry = log.byExercise?.[it.exercise_id] || { sets: [] };
    const prev = strength ? lastEntry(ev.date, ev.kind, it.exercise_id) : null;
    const prevEntry = prev?.byExercise[it.exercise_id];
    const sug = prev && suggestion(routine.progression_rule, { sets: prevEntry.target.sets, reps: prevEntry.target.reps }, prevEntry);
    const done = entry.sets.filter(s => s?.done).length;
    html += `<section class="card">
      <button class="cardhead" data-act="open" data-i="${i}" aria-expanded="${ui.open.has(i)}">
        <span class="label">${esc(ex.name_ar)}</span>${names(it.exercise_id)}<span class="qty">${esc(it.display_ar.quantity)}</span></button>
      <p>راحة ${esc(it.display_ar.rest_between_sets)} · جهد ${esc(ev.adjust ? effortText(it.effort_target) : it.display_ar.effort)} · المجموعات <b>${done}/${it.sets}</b></p>
      ${it.note_ar ? `<p class="note">${esc(it.note_ar)}</p>` : ''}
      ${ui.open.has(i) ? exerciseDetails(it.exercise_id) : ''}
      ${prev ? `<div class="prev">آخر مرة (${esc(fmtDate(prev.date))}): ${prevEntry.sets.filter(s => s?.done).map(s => ltr(`${s.kg || 0} kg × ${s.reps}`)).join(' ، ')}
        ${sug?.up ? `<br><b>⬆ ${sug.text ? esc(sug.text) : `جرّب ${ltr(`${sug.from}–${sug.to} kg`)}`}</b>` : sug ? `<br>خلّ نفس الوزن: ${ltr(sug.weight + ' kg')}` : ''}</div>` : ''}
      ${Array.from({ length: it.sets }, (_, k) => {
        const st = entry.sets[k] || {};
        const defKg = st.kg ?? entry.sets[k - 1]?.kg ?? (sug ? (sug.up && !sug.text ? sug.from : sug.weight) : '');
        return `<div class="rep ${st.done ? 'done' : ''}"><div class="row between"><span>مجموعة ${k + 1}</span><span class="row">
          ${it.hold_s && !st.done ? `<button data-act="hold" data-sec="${it.hold_s}" data-label="${esc(ex.name_ar)}">▶ ${it.hold_s} ث</button>` : ''}
          ${it.hold_s && it.per_side && !st.done ? `<button data-act="hold" data-sec="${it.hold_s}" data-label="${esc(ex.name_ar)} · الجهة الثانية">▶ الجهة 2</button>` : ''}
          <button class="tick" data-act="set" data-i="${i}" data-k="${k}" aria-pressed="${!!st.done}">${st.done ? '✓ تم' : 'تم'}</button></span></div>
          ${strength ? `<div class="row"><label>الوزن (كجم)<input id="kg${i}_${k}" data-field="kg" data-i="${i}" data-k="${k}" inputmode="decimal" value="${esc(defKg)}"></label>
            <label>العدد${it.per_side ? ' لكل جهة' : ''}<input id="rp${i}_${k}" data-field="reps" data-i="${i}" data-k="${k}" inputmode="numeric" value="${esc(st.reps ?? it.reps)}"></label></div>` : ''}
        </div>`;
      }).join('')}
      ${strength ? `<fieldset><legend>كم تكرار زيادة كنت تقدر تسوي؟</legend>${[0,1,2,3].map(v =>
        `<button class="${entry.rir === v ? 'on' : ''}" data-act="rir" data-i="${i}" data-v="${v}">${v === 3 ? '3+' : v}</button>`).join('')}</fieldset>` : ''}
    </section>`;
  });
  return html + finishForm(ev, log, false);
}

// ---------- events ----------
export function bindSession(root, date, kind, rerender) {
  const ev = () => eventFor(date, kind);
  const mutate = fn => { const e = ev(), log = ensureLog(e); fn(log, e); saveLog(log); rerender(); };
  const itemEntry = (log, i) => (log.items[i] ||= { reps: {}, times: [] });
  const exEntry = (log, e, i) => {
    const it = e.session.items[i];
    log.byExercise ||= {};
    return (log.byExercise[it.exercise_id] ||= { sets: [], target: { sets: it.sets, reps: it.reps } });
  };
  const readSet = (i, k) => ({ kg: num(root.querySelector(`#kg${i}_${k}`)?.value ?? ''), reps: num(root.querySelector(`#rp${i}_${k}`)?.value ?? '') });

  root.onclick = x => {
    const b = x.target.closest('[data-act]');
    if (!b) return;
    unlockAudio();
    const { act } = b.dataset, i = +b.dataset.i;
    if (act === 'open') { ui.open.has(i) ? ui.open.delete(i) : ui.open.add(i); rerender(); }
    else if (act === 'tired') { ui.tired = ui.tired ? null : { date }; rerender(); }
    else if (act === 'closestop') { ui.stop = false; rerender(); }
    else if (act === 'work') countdown(+b.dataset.sec, ev().session.items[i].label_ar);
    else if (act === 'hold') countdown(+b.dataset.sec, b.dataset.label);
    else if (act === 'rep') { mutate((log, e) => {
      const r = repsOf(e.session.items[i]).find(r => r.key === b.dataset.r);
      const reps = itemEntry(log, i).reps;
      if (reps[r.key]?.done) { delete reps[r.key]; stopCountdown(); ui.advice = null; }
      else { reps[r.key] = { done: true }; stopCountdown(); countdown(r.rest, 'راحة'); }
    });
      // Keep the effort picker clear of the rest timer.
      root.querySelector(`.efforts [data-i="${i}"][data-r="${b.dataset.r}"]`)?.closest('.rep').scrollIntoView({ block: 'center' });
    }
    else if (act === 'effort') mutate((log, e) => {
      const r = repsOf(e.session.items[i]).find(r => r.key === b.dataset.r), v = +b.dataset.e;
      Object.assign(itemEntry(log, i).reps[r.key], { effort: v, target: r.target });
      const text = effortAdvice(P(), v, r.target);
      ui.advice = text.length ? { i, r: r.key, text } : null;
      if (v >= 9) { ui.stop = true; stopCountdown(); }
    });
    else if (act === 'watch') {
      if (ui.watch?.i === i) {
        const sec = Math.round((Date.now() - ui.watch.start) / 100) / 10;
        ui.watch = null;
        mutate(log => itemEntry(log, i).times.push(Math.round(sec)));
      } else { ui.watch = { i, start: Date.now() }; rerender(); }
    }
    else if (act === 'manual') {
      const sec = parseMmss(root.querySelector(`#m${i}`).value);
      if (!sec) return alert('اكتب الوقت بصيغة mm:ss مثل 2:45');
      mutate(log => itemEntry(log, i).times.push(sec));
    }
    else if (act === 'deltime') { if (confirm('حذف هذا الوقت؟')) mutate(log => log.items[i].times.splice(+b.dataset.k, 1)); }
    else if (act === 'set') {
      const k = +b.dataset.k, vals = readSet(i, k);
      mutate((log, e) => {
        const entry = exEntry(log, e, i), it = e.session.items[i];
        const was = entry.sets[k]?.done;
        entry.sets[k] = { ...vals, done: !was };
        stopCountdown();
        const last = i === e.session.items.length - 1 && entry.sets.filter(s => s?.done).length >= it.sets;
        if (!was && !last) countdown(it.rest_between_sets_s, 'راحة');
      });
    }
    else if (act === 'rir') mutate((log, e) => { exEntry(log, e, i).rir = +b.dataset.v; });
  };

  root.onchange = x => {
    const t = x.target;
    if (t.dataset.field) {
      const e = ev(), log = ensureLog(e), entry = exEntry(log, e, +t.dataset.i), k = +t.dataset.k;
      entry.sets[k] = { ...entry.sets[k], [t.dataset.field]: num(t.value) };
      saveLog(log);
    } else if (t.closest('#finish')) {
      // Keep the finish form as a draft so nothing is lost if the screen redraws or the app closes.
      const log = ensureLog(ev());
      if (t.name === 'notes') log.notes = t.value;
      else if (t.name === 'effort') log.effort = +t.value;
      else if (t.name === 'knee') { log.knee = t.value; root.querySelector('#kneeadvice').hidden = t.value !== 'pain'; }
      else return;
      saveLog(log);
    }
  };
  root.oninput = x => {
    if (x.target.name !== 'notes') return;
    const log = ensureLog(ev());
    log.notes = x.target.value;
    saveLog(log);
  };
  root.onsubmit = x => {
    x.preventDefault();
    const status = new FormData(x.target).get('status');
    if (!status) return alert('اختر حالة الحصة أولاً');
    stopCountdown();
    mutate(log => { log.status = status; });
  };
}
setInterval(() => {
  const el = ui.watch && document.getElementById('w' + ui.watch.i);
  if (el) {
    const s = (Date.now() - ui.watch.start) / 1000;
    el.textContent = `${mmss(s)}.${Math.floor(s * 10) % 10}`;
  }
}, 100);
